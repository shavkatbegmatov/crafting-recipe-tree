"""Botning qazishi: SCBotExtractionInfo (55) o'qilishi, hozirgi tezlik va saytga yuborilishi.

    python -m unittest test_bot_mining
"""
from __future__ import annotations

import struct
import unittest
import uuid

import bot_mining
import erz_protocol as ep
import market_db
import site_sync
from recorder import Recorder

BOT = '3f09f548-1c2d-4e5f-8a6b-7c8d9e0f1a2b'
OTHER = '11111111-2222-4333-8444-555555555555'


def _values(items: dict[str, float]) -> bytes:
    out = bytes([len(items)])
    for code, raw in items.items():
        out += bytes([ep.ITEM_ID[code]]) + struct.pack('<d', raw)
    return out


def extraction_msg(bot: str, gathered: dict, missed: dict | None = None, last: dict | None = None,
                   elapsed: float = 0.0) -> bytes:
    """55 | uuid | gathered | missed | lastGather | f64 elapsedSec (miqdorlar protokol birligida)."""
    return (bytes([ep.TYPE_BOT_EXTRACTION]) + uuid.UUID(bot).bytes + _values(gathered)
            + _values(missed or {}) + _values(last or {}) + struct.pack('<d', elapsed))


def inventory_patch(bot: str, code: str, raw: float) -> bytes:
    """54 | uuid | 01 | u8 1 | u8 item | f64 — 28 bayt (yozuvlarda 55 dan oldin keladi)."""
    return (bytes([ep.TYPE_BOT_INVENTORY]) + uuid.UUID(bot).bytes + bytes([ep.INV_PARTIAL, 1, ep.ITEM_ID[code]])
            + struct.pack('<d', raw))


def inventory_full(bot: str, items: dict[str, float]) -> bytes:
    """54 | uuid | 00 | u8 itemlar soni | har item o'z indeksida f64 (o'yinga kirishda keladi)."""
    raw = [items.get(code, 0.0) for code in ep.ITEMS]
    return (bytes([ep.TYPE_BOT_INVENTORY]) + uuid.UUID(bot).bytes + bytes([ep.INV_FULL, len(raw)])
            + struct.pack(f'<{len(raw)}d', *raw))


class ParseExtractionTest(unittest.TestCase):
    def test_parses_real_layout(self):
        msg = extraction_msg(BOT, {'Chalcopyrite': 6042.0, 'Bismuth': 582.0, 'Block': 3.0},
                             last={'Chalcopyrite': 12.0}, elapsed=378.4)
        ext, end = ep.parse_bot_extraction(msg)
        self.assertEqual(end, len(msg))
        self.assertEqual(ext['bot_id'], BOT)
        # kg itemlar 1/100 da, dona itemlar o'zgarmaydi
        self.assertEqual(ext['gathered'], {'Chalcopyrite': 60.42, 'Bismuth': 5.82, 'Block': 3.0})
        self.assertEqual(ext['missed'], {})
        self.assertEqual(ext['last'], {'Chalcopyrite': 0.12})
        self.assertEqual(ext['elapsed'], 378.4)

    def test_found_after_inventory_patch_for_known_bot(self):
        frame = (inventory_patch(BOT, 'Chalcopyrite', 1500.0)
                 + extraction_msg(BOT, {'Chalcopyrite': 900.0}, elapsed=12.0) + bytes([53, 0, 0]))
        found = ep.find_bot_extractions(frame, {BOT})
        self.assertEqual([e['gathered'] for e in found], [{'Chalcopyrite': 9.0}])
        # noma'lum bot freym o'rtasida — tashlanadi
        self.assertEqual(ep.find_bot_extractions(frame, set()), [])
        # freym boshida — qabul qilinadi (bot shu xabardan aniqlanadi)
        self.assertEqual(len(ep.find_bot_extractions(extraction_msg(OTHER, {'Quartz': 51.0}), set())), 1)

    def test_rejects_garbage(self):
        bad = [
            extraction_msg(BOT, {'Quartz': 51.0}, elapsed=-1.0),
            extraction_msg(BOT, {'Quartz': -5.0}),
            extraction_msg(BOT, {'Quartz': 51.0})[:-3],
            # item id oralig'idan tashqari
            bytes([ep.TYPE_BOT_EXTRACTION]) + uuid.UUID(BOT).bytes + bytes([1, 250]) + struct.pack('<d', 1.0)
            + bytes([0, 0]) + struct.pack('<d', 1.0),
        ]
        for msg in bad:
            with self.subTest(msg=msg.hex()):
                self.assertEqual(ep.find_bot_extractions(msg, {BOT}), [])


def _ext(elapsed: float, gathered: dict[str, float], missed: dict[str, float] | None = None) -> dict:
    return {'bot_id': BOT, 'gathered': gathered, 'missed': missed or {}, 'last': {}, 'elapsed': elapsed}


class ExtractionTrackerTest(unittest.TestCase):
    def test_current_minerals_and_rates(self):
        tr = bot_mining.ExtractionTracker()
        t0 = 1_800_000_000.0
        # 0..60 s: mis rudasi 0,5 kg/s; 60..120 s: faqat vismut 0,1 kg/s
        for s in range(0, 121):
            chalco = 0.5 * min(s, 60)
            bismuth = 0.1 * max(0, s - 60)
            g = {'Chalcopyrite': chalco}
            if bismuth:
                g['Bismuth'] = bismuth
            tr.add(_ext(float(s), g), t0 + s)
        snap = tr.snapshot(BOT, t0 + 120)
        self.assertEqual(snap['elapsed'], 120.0)
        self.assertEqual(snap['at'], int((t0 + 120) * 1000))
        by_code = {i['code']: i for i in snap['items']}
        self.assertEqual(by_code['Chalcopyrite']['amount'], 30.0)
        self.assertEqual(by_code['Chalcopyrite']['rate'], 0.0)
        self.assertAlmostEqual(by_code['Bismuth']['rate'], 360.0, delta=1.0)
        # hozir qazilayotgani birinchi
        self.assertEqual(snap['items'][0]['code'], 'Bismuth')
        self.assertEqual(bot_mining.active_codes(snap), {'Bismuth'})

    def test_young_session_uses_session_average(self):
        tr = bot_mining.ExtractionTracker()
        tr.add(_ext(4.0, {'Alumite': 2.0, 'Quartz': 4.0}), 100.0)
        snap = tr.snapshot(BOT, 100.0)
        rates = {i['code']: i['rate'] for i in snap['items']}
        self.assertEqual(rates, {'Quartz': 3600.0, 'Alumite': 1800.0})

    def test_joined_mid_session_measures_from_first_seen(self):
        tr = bot_mining.ExtractionTracker()
        for k in range(0, 21):
            tr.add(_ext(500.0 + k, {'Apatite': 100.0 + k * 0.2, 'WasteRock': 40.0}), 1000.0 + k)
        rates = {i['code']: i['rate'] for i in tr.snapshot(BOT, 1020.0)['items']}
        self.assertAlmostEqual(rates['Apatite'], 720.0, delta=1.0)
        self.assertEqual(rates['WasteRock'], 0.0)

    def test_new_session_resets_and_stale_disappears(self):
        tr = bot_mining.ExtractionTracker()
        tr.add(_ext(300.0, {'Platinum': 50.0}), 10.0)
        tr.add(_ext(1.0, {'Iridium': 0.2}), 11.0)
        snap = tr.snapshot(BOT, 11.0)
        self.assertEqual([i['code'] for i in snap['items']], ['Iridium'])
        self.assertTrue(tr.active(BOT, 11.0 + bot_mining.STALE))
        self.assertIsNone(tr.snapshot(BOT, 11.0 + bot_mining.STALE + 0.5))
        self.assertIsNone(tr.snapshot(OTHER, 11.0))

    def test_missed_is_reported(self):
        tr = bot_mining.ExtractionTracker()
        tr.add(_ext(30.0, {'Quartz': 12.0}, {'Quartz': 1.5, 'Beryl': 0.4}), 5.0)
        items = {i['code']: i for i in tr.snapshot(BOT, 5.0)['items']}
        self.assertEqual(items['Quartz']['missed'], 1.5)
        self.assertEqual(items['Beryl'], {'code': 'Beryl', 'amount': 0.0, 'rate': 0.0, 'missed': 0.4})


class _FakeLive:
    def __init__(self):
        self.updates: list[dict | None] = []

    def add_points(self, points):
        pass

    def update(self, bot_id, ts, x, y, name=None, status=None):
        self.updates.append(status)

    def add_deals(self, *a, **k):
        pass


class RecorderMiningTest(unittest.TestCase):
    def test_extraction_reaches_live_status(self):
        db = market_db.connect(':memory:')
        self.addCleanup(db.close)
        market_db.mark_own_bot(db, BOT, 1.0)
        live = _FakeLive()
        rec = Recorder(db, verbose=False, raw_dir=None, live=live)
        t0 = 1_800_000_000.0
        rec.tracks.observe(BOT, t0, 8212, 26132)
        frame = inventory_patch(BOT, 'Chalcopyrite', 6042.0) + extraction_msg(
            BOT, {'Chalcopyrite': 6042.0, 'Bismuth': 582.0}, last={'Chalcopyrite': 12.0}, elapsed=378.0)
        rec.on_bot_frame(frame, t0 + 1)
        status = live.updates[-1]
        self.assertEqual(status['extraction']['elapsed'], 378.0)
        self.assertEqual({i['code'] for i in status['extraction']['items']}, {'Chalcopyrite', 'Bismuth'})
        self.assertEqual(status['cargo'], [{'code': 'Chalcopyrite', 'amount': 60.42}])
        # xabar kelmay qo'ysa — keyingi holatda qazish yo'q
        rec.on_bot_frame(inventory_patch(BOT, 'Chalcopyrite', 6100.0), t0 + 1 + bot_mining.STALE + 1)
        self.assertNotIn('extraction', live.updates[-1])

    def test_cargo_is_partial_until_full_list_seen(self):
        db = market_db.connect(':memory:')
        self.addCleanup(db.close)
        market_db.mark_own_bot(db, BOT, 1.0)
        live = _FakeLive()
        rec = Recorder(db, verbose=False, raw_dir=None, live=live)
        t0 = 1_800_000_000.0
        rec.tracks.observe(BOT, t0, 8212, 26132)
        # recorder o'yin davomida ishga tushgan: faqat o'zgargan mineral keladi
        rec.on_bot_frame(inventory_patch(BOT, 'Chalcopyrite', 6042.0), t0 + 1)
        self.assertIs(live.updates[-1]['cargoFull'], False)
        # o'yinga qayta kirish: to'liq ro'yxat, keyingi o'zgarishlar uni buzmaydi
        rec.on_bot_frame(inventory_full(BOT, {'Chalcopyrite': 6042.0, 'Rhodium': 500.0}), t0 + 2)
        self.assertIs(live.updates[-1]['cargoFull'], True)
        rec.on_bot_frame(inventory_patch(BOT, 'Chalcopyrite', 6100.0), t0 + 3)
        status = live.updates[-1]
        self.assertIs(status['cargoFull'], True)
        self.assertEqual({i['code']: i['amount'] for i in status['cargo']}, {'Chalcopyrite': 61.0, 'Rhodium': 5.0})


class LivePusherExtractionTest(unittest.TestCase):
    def _st(self, elapsed: float | None, codes: dict[str, float] | None = None) -> dict:
        st = {'cargoKg': 10.0}
        if elapsed is not None:
            st['extraction'] = {'at': 1, 'elapsed': elapsed,
                                'items': [{'code': c, 'amount': 1.0, 'rate': r} for c, r in (codes or {}).items()]}
        return st

    def test_start_and_stop_are_urgent(self):
        self.assertTrue(site_sync._status_changed_urgently(self._st(None), self._st(1.0, {'Quartz': 5.0})))
        self.assertTrue(site_sync._status_changed_urgently(self._st(30.0, {'Quartz': 5.0}), self._st(None)))
        self.assertFalse(site_sync._status_changed_urgently(self._st(30.0, {'Quartz': 5.0}),
                                                            self._st(31.0, {'Quartz': 5.0})))

    def test_progress_and_mineral_change_are_notable(self):
        prev = self._st(30.0, {'Quartz': 5.0})
        self.assertFalse(site_sync._status_changed_notably(prev, self._st(35.0, {'Quartz': 5.0})))
        self.assertTrue(site_sync._status_changed_notably(prev, self._st(40.0, {'Quartz': 5.0})))
        self.assertTrue(site_sync._status_changed_notably(prev, self._st(32.0, {'Quartz': 5.0, 'Beryl': 1.0})))

    def test_payload_contains_extraction_copy(self):
        pusher = site_sync.LivePusher({'url': 'https://example.invalid', 'token': 'erzm_testtoken123'})
        st = self._st(12.0, {'Quartz': 5.0})
        pusher.update(BOT, 1000.0, 5, 6, 'Bot 1', status=st)
        st['extraction']['items'][0]['rate'] = 999.0   # chaqiruvchi o'zgartirsa ham nusxa buzilmaydi
        due = pusher.due(1000.5)
        self.assertEqual(due[0]['extraction']['items'][0]['rate'], 5.0)


if __name__ == '__main__':
    unittest.main()

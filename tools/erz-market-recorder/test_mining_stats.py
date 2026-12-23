"""Qazish ko'paytmalari: ko'nikma formulasi, darajalar, bot xossalari va saytga yuborish."""
from __future__ import annotations

import os
import struct
import tempfile
import unittest
import uuid
from unittest.mock import patch

import erz_protocol as ep
import market_db
import mining_stats as ms
import site_sync
from recorder import Recorder

BOT = '0a0a0a0a-1111-4111-8111-111111111111'
BOT2 = '0b0b0b0b-1111-4111-8111-111111111111'
FOREIGN = '99999999-2222-4222-8222-222222222222'

# O'yin qoidalaridagi haqiqiy formulalar (5.23.0)
MINING = {'type': 'linear', 'a': 1433.0, 'delta': 50.0, 'limit': 555.0, 'progressive': False, 'smart': True}
GRANULATION = {'type': 'linear', 'a': 1111.0, 'delta': 222.0, 'qidelta': 1e-5, 'dxdelta': 1e-7,
               'limit': 555.0, 'limit2': 1800.0, 'progressive': False, 'smart': True}
SELECTIVITY = {'type': 'exp', 'a': 702.0, 'b': 100.0, 'start': 0.0, 'lambda': 222.0, 'ldelta': -0.1,
               'sdelta': 0.0002, 'cdelta': -8e-08, 'min': 100.0, 'max': 700.0, 'progressive': False, 'smart': False}
FLAT = {'type': 'linear', 'a': 1000.0, 'delta': 100.0, 'progressive': False, 'smart': False}
LAWS = {0: MINING, 3: SELECTIVITY, 13: GRANULATION}


def law(d: dict) -> bytes:
    out = bytes([ms._LAW_TYPES.index(d['type'])]) + struct.pack('<d', d['a'])
    for name in ms._LAW_FIELDS:
        out += b'\x01' + struct.pack('<d', d[name]) if name in d else b'\x00'
    return out + bytes([d['progressive'], d['smart']])


def abilities(n: int = 16) -> bytes:
    out = bytes([n])
    for key in range(n):
        out += bytes([key, 0, 1]) + (b'\x01\x03' if key == 13 else b'\x00') + (b'\x01\x00' if key else b'\x00')
        out += struct.pack('<iiff', key * 5, 0, 1.5, -0.5) + law(FLAT) * 2 + law(LAWS.get(key, FLAT))
    return out


def levels(states: dict[int, int], installed: list[int], empty: int = 2) -> bytes:
    out = bytes([len(installed) + empty]) + b''.join(bytes([1, k]) for k in installed) + b'\x00' * empty
    out += bytes([len(states)])
    return out + b''.join(bytes([k]) + struct.pack('<idi', lv, 1234.0, 1) for k, lv in states.items())


def bot(bot_id: str, name: str, *, drill: float, body: float, slots: list[str | None],
        items: dict[str, float] | None = None) -> bytes:
    raw = name.encode('utf-8')
    out = uuid.UUID(bot_id).bytes + bytes([len(raw)]) + raw + b'\x00\x99\x66\x00\x00'
    out += bytes([len(slots)]) + b''.join(b'\x01\x01' + bytes([ep.ITEM_ID[c]]) if c else b'\x00\x00' for c in slots)
    out += b'\x00' * 6 + struct.pack('<dd', 319.0, 650_871.0) + bytes([len(ep.ITEMS)])
    for i, code in enumerate(ep.ITEMS):
        out += bytes([i]) + struct.pack('<d', (items or {}).get(code, 1.0))
    return out + struct.pack('<dd', drill, body) + b'\x00' * 18


SLOTS = ['BodyCargo', None, 'Hull', 'Impactor', None, None, 'Hull', None]


def init_frame(states: dict[int, int], installed: list[int], *bots: bytes) -> bytes:
    return (b'\x08\x1e\x00' + b'\x07' * 40 + abilities() + b'\xff' * 30 + levels(states, installed)
            + b'\xff' * 30 + b''.join(bots) + b'\xff' * 10)


class EffectValueTest(unittest.TestCase):
    def test_o_yindagi_qiymatlar(self):
        # o'yin oynasida: «добыча (×2.05)» va «грануляция (×3.09)»
        self.assertAlmostEqual(ms.effect_value(MINING, 135) / 1000, 2.0484, places=4)
        self.assertAlmostEqual(ms.effect_value(GRANULATION, 46) / 1000, 3.0881, places=4)

    def test_kamayuvchi_formula_va_chegaralar(self):
        values = [ms.effect_value(SELECTIVITY, n) for n in (1, 25, 54, 5000)]
        self.assertEqual(values, sorted(values, reverse=True))
        self.assertEqual(values[0], 700.0)
        self.assertEqual(values[-1], 100.0)

    def test_yaxlitlash(self):
        base = {'type': 'linear', 'a': 0.0, 'progressive': False, 'smart': True}
        self.assertEqual(ms.effect_value({**base, 'delta': 33.0}, 1), 30.0)
        self.assertEqual(ms.effect_value({**base, 'delta': 110.0}, 1), 100.0)
        self.assertEqual(ms.effect_value({**base, 'delta': 260.0}, 1), 300.0)
        self.assertEqual(ms.effect_value({**base, 'smart': False, 'delta': 7.3, 'roundTo': 5.0}, 1), 5.0)


class MiningStatsTest(unittest.TestCase):
    def setUp(self):
        self.frame = init_frame(
            {0: 135, 3: 54, 13: 46, 15: 99}, [0, 13, 15],
            bot(BOT, 'Bot 3', drill=4.0, body=1.1, slots=SLOTS),
            bot(FOREIGN, 'Begona', drill=9.0, body=9.0, slots=SLOTS),
            bot(BOT2, 'Bot 1', drill=1.0, body=1.0, slots=[None] * 8, items={'Quartz': 1.5}))
        self.own = {BOT: 'Bot 3', BOT2: 'Bot 1'}.keys()

    def test_kirish_freymidan(self):
        st = ms.MiningStats()
        self.assertTrue(st.observe(self.frame, 100.0, self.own))
        # 3 (Selectivity) o'rganilgan, lekin o'rnatilmagan — ta'siri yo'q; 15 qazishga tegishli emas
        self.assertEqual(st.skills, {'Mining': {'level': 135, 'mult': 2.0484},
                                     'Granulation': {'level': 46, 'mult': 3.0881}})
        self.assertEqual(st.bots, {
            BOT: {'drill': 4.0, 'body': 1.1, 'items': {}, 'drillCode': 'Impactor', 'bodyCode': 'BodyCargo'},
            BOT2: {'drill': 1.0, 'body': 1.0, 'items': {'Quartz': 1.5}, 'drillCode': None, 'bodyCode': None},
        })
        self.assertFalse(st.observe(self.frame, 200.0, self.own))
        self.assertEqual(st.captured, 100.0)

    def test_daraja_va_jihoz_keyin_o_zgarsa(self):
        first = ms.MiningStats()
        first.observe(self.frame, 100.0, self.own)
        st = ms.MiningStats(first.state)
        # SCUserInfo (13) da formulalar yo'q — saqlanganlari ishlatiladi
        info = bytes([ep.TYPE_USER_INFO]) + b'\xff' * 9
        # ro'yxat avvalgidan qisqa — tasodifiy moslik, darajalar buzilmaydi
        self.assertFalse(st.observe(info + levels({0: 0}, [0]) + b'\x00' * 40, 150.0, self.own))
        self.assertTrue(st.observe(info + levels({0: 136, 3: 54, 13: 46, 15: 99}, [0, 13]), 200.0, self.own))
        self.assertEqual(st.skills['Mining']['level'], 136)
        self.assertGreater(st.skills['Mining']['mult'], 2.0484)
        status = bytes([ep.TYPE_PLAY_STATUS]) + bot(BOT, 'Bot 3', drill=1.0, body=1.1, slots=SLOTS)
        self.assertTrue(st.observe(status, 300.0, self.own))
        self.assertEqual(st.bots[BOT]['drill'], 1.0)
        self.assertIn(BOT2, st.bots)

    def test_boshqa_va_buzilgan_freymlar(self):
        st = ms.MiningStats()
        for frame in (b'', b'\x15' + self.frame[1:], self.frame[:200], b'\x08' + b'\x00' * 500,
                      bytes([ep.TYPE_USER_INFO]) + levels({0: 5}, [0])):   # formulalarsiz daraja — hisoblab bo'lmaydi
            self.assertFalse(st.observe(frame, 1.0, self.own))
        self.assertEqual((st.skills, st.bots), ({}, {}))


class RecorderMiningStatsTest(unittest.TestCase):
    CFG = {'url': 'https://sayt', 'token': 'erzm_x'}

    def setUp(self):
        self.db = market_db.connect(':memory:')
        self.addCleanup(self.db.close)
        market_db.mark_own_bot(self.db, BOT, 1.0)
        self.frame = init_frame({0: 135}, [0], bot(BOT, 'Bot 3', drill=4.0, body=1.1, slots=SLOTS))

    def test_saqlangan_kirishdan_boshlanadi_va_bir_marta_yuboriladi(self):
        with tempfile.TemporaryDirectory() as raw:
            with open(os.path.join(raw, 'frames-20261201.bin'), 'wb') as f:
                f.write(struct.pack('<dI', 1_796_000_000.0, len(self.frame)) + self.frame)
            with open(os.path.join(raw, 'frames-20261202.bin'), 'wb') as f:
                f.write(struct.pack('<dI', 1_796_100_000.0, 3) + b'\x16ab')
            rec = Recorder(self.db, verbose=False, raw_dir=raw)
        self.assertEqual(rec.stats.captured, 1_796_000_000.0)
        with patch('site_sync.push', return_value={}) as push:
            self.assertTrue(site_sync.sync_mining(self.db, self.CFG))
            self.assertFalse(site_sync.sync_mining(self.db, self.CFG))
        (_, payload, path), _ = push.call_args
        self.assertEqual(path, '/api/market/map/mining')
        self.assertEqual(payload['skills'], [{'code': 'Mining', 'level': 135, 'mult': 2.0484}])
        self.assertEqual(payload['bots'], [{'id': BOT, 'drill': 4.0, 'body': 1.1, 'drillCode': 'Impactor',
                                            'bodyCode': 'BodyCargo', 'items': []}])
        # qayta ishga tushganda bazadagi holat o'qiladi
        self.assertEqual(Recorder(self.db, verbose=False, raw_dir=None).stats.state['skills'], rec.stats.skills)

    def test_vaqtincha_xatoda_qayta_yuboriladi_rad_etilsa_yo_q(self):
        Recorder(self.db, verbose=False, raw_dir=None).on_mining_stats(self.frame, 5.0)
        with patch('site_sync.push', side_effect=site_sync.RetryLater('404')):
            self.assertRaises(site_sync.RetryLater, site_sync.sync_mining, self.db, self.CFG)
        with patch('site_sync.push', side_effect=site_sync.Rejected('400')) as push:
            self.assertFalse(site_sync.sync_mining(self.db, self.CFG, log=lambda _: None))
            self.assertFalse(site_sync.sync_mining(self.db, self.CFG, log=lambda _: None))
        self.assertEqual(push.call_count, 1)


if __name__ == '__main__':
    unittest.main()

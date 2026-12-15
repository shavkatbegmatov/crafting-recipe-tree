import pathlib
import struct
import sys
import unittest
import uuid
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'erz-market-recorder'))

import erz_protocol  # noqa: E402
import recorder  # noqa: E402
import site_sync  # noqa: E402


def _uvarint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def _str(s: str) -> bytes:
    raw = s.encode('utf-8')
    return bytes([len(raw)]) + raw


def _build_notif_deals(notif_id: str, bases: list[dict], cashback: float = 0.0,
                       rem: int = 1, att: int = 0) -> bytes:
    out = bytearray([erz_protocol.NOTIF_MARKET_DEALS])
    out += uuid.UUID(notif_id).bytes
    out += bytes([rem, att])
    out += _uvarint(len(bases))
    for b in bases:
        if b.get('base_id'):
            out.append(1)
            out += uuid.UUID(b['base_id']).bytes
        else:
            out.append(0)
        if b.get('name_en'):
            out.append(1)
            out += _str(b['name_en'])
        else:
            out.append(0)
        if b.get('name_ru'):
            out.append(1)
            out += _str(b['name_ru'])
        else:
            out.append(0)
        deals = b['deals']
        out += _uvarint(len(deals))
        for d in deals:
            out += uuid.UUID(d['order_id']).bytes
            iid = erz_protocol.ITEM_ID[d['code']]
            out.append(iid)
            price_raw = float(d['price']) * 100.0
            qty_raw = float(d['qty']) if d['code'] in erz_protocol.PIECE_ITEMS else float(d['qty']) * 100.0
            if d['side'] == 'ask':
                qty_raw = -qty_raw
                fed_raw = float(d['fed']) * 100.0
            else:
                fed_raw = -float(d['fed']) * 100.0
            out += struct.pack('<3d', price_raw, qty_raw, fed_raw)
    out += struct.pack('<d', cashback * 100.0)
    return bytes(out)


NID_1 = str(uuid.UUID('24bd4e3b-619c-42b5-a567-f6187361d1c1'))
NID_2 = str(uuid.UUID('34bd4e3b-619c-42b5-a567-f6187361d1c2'))
DIA = 'd1a00000-0000-4000-8000-000000000003'
CARPO = 'ca62a000-0000-4000-8000-000000000002'
OID_1 = str(uuid.UUID('94a4196a-0000-4000-8000-000000000001'))
OID_2 = str(uuid.UUID('94a4196a-0000-4000-8000-000000000002'))
OID_3 = str(uuid.UUID('94a4196a-0000-4000-8000-000000000003'))


class TestProtocolMarketDeals(unittest.TestCase):
    def test_upsert_sell_buy_pieces_and_before_id(self):
        payload = _build_notif_deals(
            NID_1,
            [{
                'base_id': DIA,
                'name_en': 'Dia Hub',
                'name_ru': 'Хаб «Диа»',
                'deals': [
                    {'order_id': OID_1, 'code': 'Water', 'side': 'ask', 'price': 15.99, 'qty': 500.0, 'fed': 7995.0},
                    {'order_id': OID_2, 'code': 'Drill', 'side': 'bid', 'price': 1500.0, 'qty': 2.0, 'fed': 3000.0},
                ],
            }],
            cashback=39.98,
        )
        # Without beforeId (0x00)
        frame1 = bytes([erz_protocol.TYPE_NOTIFICATION_UPSERT]) + payload + b'\x00'
        evs1 = erz_protocol.find_market_deals_events(frame1)
        self.assertEqual(len(evs1), 1)
        self.assertEqual(evs1[0]['kind'], 'upsert')
        self.assertEqual(evs1[0]['id'], NID_1)
        self.assertEqual(evs1[0]['cashback'], 39.98)
        d0, d1 = evs1[0]['bases'][0]['deals']
        self.assertEqual((d0['code'], d0['side'], d0['qty'], d0['price'], d0['fed']), ('Water', 'ask', 500.0, 15.99, 7995.0))
        self.assertEqual((d1['code'], d1['side'], d1['qty'], d1['price'], d1['fed']), ('Drill', 'bid', 2.0, 1500.0, 3000.0))

        # Concatenated after 25-byte SCUserInventory and with beforeId present (0x01 + uuid4)
        inv = bytes([erz_protocol.TYPE_USER_INVENTORY]) + struct.pack('<3d', 900000.0, 0.0, 0.0)
        frame2 = inv + bytes([erz_protocol.TYPE_NOTIFICATION_UPSERT]) + payload + b'\x01' + uuid.UUID(NID_2).bytes
        evs2 = erz_protocol.find_market_deals_events(frame2)
        self.assertEqual(len(evs2), 1)
        self.assertEqual(evs2[0]['kind'], 'upsert')

    def test_uvarint_deals_above_127_and_full_empty_and_remove(self):
        deals = [
            {'order_id': str(uuid.UUID(int=(uuid.UUID(OID_1).int + i))),
             'code': 'Alumite', 'side': 'ask', 'price': 4.0, 'qty': 10.0, 'fed': 40.0}
            for i in range(130)
        ]
        # Ensure UUID v4 bits remain valid
        for i, d in enumerate(deals):
            b = bytearray(uuid.UUID(OID_1).bytes)
            b[14] = (i >> 8) & 0xFF
            b[15] = i & 0xFF
            d['order_id'] = str(uuid.UUID(bytes=bytes(b)))
        payload = _build_notif_deals(NID_1, [{'base_id': DIA, 'name_en': 'Dia', 'name_ru': None, 'deals': deals}])
        frame_full = bytes([erz_protocol.TYPE_NOTIFICATIONS_FULL, 1]) + payload
        evs = erz_protocol.find_market_deals_events(frame_full)
        self.assertEqual(len(evs), 1)
        self.assertEqual(evs[0]['kind'], 'full')
        self.assertEqual(len(evs[0]['bases'][0]['deals']), 130)

        self.assertEqual(erz_protocol.find_market_deals_events(bytes([erz_protocol.TYPE_NOTIFICATIONS_FULL, 0])),
                         [{'kind': 'full_empty'}])
        rm_frame = bytes([erz_protocol.TYPE_NOTIFICATION_REMOVE]) + uuid.UUID(NID_1).bytes
        self.assertEqual(erz_protocol.find_market_deals_events(rm_frame), [{'kind': 'remove', 'id': NID_1}])

    def test_rejects_malformed_and_sign_mismatch(self):
        bad = bytearray(_build_notif_deals(
            NID_1,
            [{'base_id': DIA, 'name_en': 'Dia', 'name_ru': None,
              'deals': [{'order_id': OID_1, 'code': 'Water', 'side': 'ask', 'price': 10.0, 'qty': 10.0, 'fed': 100.0}]}],
        ))
        # Corrupt qty sign to positive while fed is positive (qty_raw is right before fed_raw and cashback)
        struct.pack_into('<d', bad, len(bad) - 24, 1000.0)
        frame = bytes([erz_protocol.TYPE_NOTIFICATION_UPSERT]) + bytes(bad) + b'\x00'
        self.assertEqual(erz_protocol.find_market_deals_events(frame), [])


class TestMarketDealsTracker(unittest.TestCase):
    def test_full_baseline_then_upsert_delta_and_remove_cycle(self):
        tr = recorder.MarketDealsTracker()
        full_ev = {
            'kind': 'full', 'id': NID_1, 'cashback': 10.0,
            'bases': [{'base_id': DIA, 'name_en': 'Dia Hub', 'name_ru': 'Хаб «Диа»',
                       'deals': [{'order_id': OID_1, 'code': 'Water', 'side': 'ask', 'qty': 100.0, 'price': 15.0, 'fed': 1500.0}]}],
        }
        # Cold baseline emits nothing
        self.assertEqual(tr.apply(full_ev), ([], 0.0, True))
        # Replay emits nothing
        self.assertEqual(tr.apply(full_ev), ([], 0.0, False))

        # Upsert with partial fill on OID_1 + new OID_2
        up_ev = {
            'kind': 'upsert', 'id': NID_1, 'cashback': 25.0,
            'bases': [{'base_id': DIA, 'name_en': 'Dia Hub', 'name_ru': 'Хаб «Диа»',
                       'deals': [
                           {'order_id': OID_1, 'code': 'Water', 'side': 'ask', 'qty': 160.0, 'price': 15.0, 'fed': 2400.0},
                           {'order_id': OID_2, 'code': 'Quartz', 'side': 'ask', 'qty': 50.0, 'price': 12.0, 'fed': 600.0},
                       ]}],
        }
        deals, cb, ch = tr.apply(up_ev)
        self.assertTrue(ch)
        self.assertEqual(cb, 15.0)
        self.assertEqual(len(deals), 2)
        self.assertEqual((deals[0]['orderId'], deals[0]['qty'], deals[0]['total']), (OID_1, 60.0, 900.0))
        self.assertEqual((deals[1]['orderId'], deals[1]['qty'], deals[1]['total']), (OID_2, 50.0, 600.0))

        # Remove notification then new notification id emits immediately
        self.assertEqual(tr.apply({'kind': 'remove', 'id': NID_1}), ([], 0.0, True))
        up_new = {
            'kind': 'upsert', 'id': NID_2, 'cashback': 5.0,
            'bases': [{'base_id': CARPO, 'name_en': 'Carpo', 'name_ru': None,
                       'deals': [{'order_id': OID_3, 'code': 'Alumite', 'side': 'ask', 'qty': 100.0, 'price': 4.0, 'fed': 400.0}]}],
        }
        deals2, cb2, ch2 = tr.apply(up_new)
        self.assertTrue(ch2)
        self.assertEqual(cb2, 5.0)
        self.assertEqual(len(deals2), 1)
        self.assertEqual(deals2[0]['baseName'], 'Carpo')

    def test_cold_start_single_upsert_with_matching_fed_delta(self):
        tr = recorder.MarketDealsTracker()
        ev = {
            'kind': 'upsert', 'id': NID_1, 'cashback': 0.0,
            'bases': [{'base_id': DIA, 'name_en': 'Dia', 'name_ru': None,
                       'deals': [{'order_id': OID_1, 'code': 'Water', 'side': 'ask', 'qty': 100.0, 'price': 15.0, 'fed': 1500.0}]}],
        }
        deals, cb, ch = tr.apply(ev, recent_fed_delta=1500.0)
        self.assertTrue(ch)
        self.assertEqual(len(deals), 1)
        self.assertEqual(deals[0]['total'], 1500.0)


class TestLivePusherDeals(unittest.TestCase):
    def test_deals_settle_merges_and_flushes_before_wallet(self):
        live = site_sync.LivePusher({'url': 'https://example.invalid', 'token': 'erzm_testtoken123'})
        t0 = 1_700_000_000.0
        live.update_wallet(t0, 10000.0)
        live.mark_wallet_sent(10000.0)

        d1 = {'orderId': OID_1, 'baseId': DIA, 'baseName': 'Хаб «Диа»',
              'code': 'Water', 'side': 'ask', 'qty': 100.0, 'price': 15.0, 'total': 1500.0}
        d2 = {'orderId': OID_1, 'baseId': DIA, 'baseName': 'Хаб «Диа»',
              'code': 'Water', 'side': 'ask', 'qty': 50.0, 'price': 15.0, 'total': 750.0}
        live.add_deals(t0 + 0.1, [d1], 5.0)
        live.add_deals(t0 + 0.4, [d2], 2.5)
        live.update_wallet(t0 + 0.4, 12257.5)

        # Before DEALS_SETTLE (1.0s): neither deals nor wallet should flush
        self.assertIsNone(live.due_deals(t0 + 0.8))
        self.assertIsNone(live.due_wallet(t0 + 2.5))

        # After DEALS_SETTLE: deals flush with attached balance
        due = live.due_deals(t0 + 1.5)
        self.assertIsNotNone(due)
        self.assertEqual(due['balance'], 12257.5)
        self.assertEqual(due['cashback'], 7.5)
        self.assertEqual(len(due['deals']), 1)
        self.assertEqual(due['deals'][0]['qty'], 150.0)
        self.assertEqual(due['deals'][0]['total'], 2250.0)

        # LivePusher.run() flushes /api/market/deals before /api/market/wallet even with 0 bots
        pushed = []

        def fake_push(_cfg, payload, path, timeout=None):
            pushed.append((path, payload))
            if len(pushed) >= 2:
                live.stopped = True
            return {'ok': True}

        with patch('site_sync.time.sleep', return_value=None), \
             patch('site_sync.time.time', side_effect=[t0 + 1.6, t0 + 2.6]), \
             patch('site_sync.push', side_effect=fake_push):
            live.run()

        self.assertEqual([p[0] for p in pushed], [site_sync.DEALS_PATH, site_sync.WALLET_PATH])


if __name__ == '__main__':
    unittest.main()

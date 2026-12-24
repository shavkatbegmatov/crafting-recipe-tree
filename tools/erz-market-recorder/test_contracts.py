"""contracts.py testlari: SCContractsState tuzilishi, freymdan topish, saqlash va saytga yuborish.

Xabar o'yin klientidagi `deserialize` tartibida sun'iy yig'iladi.
"""
import struct
import unittest
import uuid
from contextlib import redirect_stdout
from io import StringIO
from unittest.mock import patch

import contracts
import market_db
import site_sync
from erz_protocol import ITEMS, ParseError, game_amount
from recorder import Recorder

UID = '11112222-3333-4444-5555-666677778888'
QUARTZ, WATER = ITEMS.index('Quartz'), ITEMS.index('Water')
BOUNDARY, END = 1_798_000_000.0, 1_799_000_000.0


def amounts(items):
    return bytes([len(items)]) + b''.join(struct.pack('<Bd', i, raw) for i, raw in items)


def head(company=0, project=2, template=9, stage_type=1, number=3):
    return struct.pack('<BBBBi', company, project, template, stage_type, number)


def progress(fed=250_000.0, delta=1, done=4, cap=10, x=-1200, y=860):
    return struct.pack('<diiiii', fed, delta, done, cap, x, y)


def offer(recipe=((QUARTZ, 5000.0),), base=True, seconds=86400.0, target=0, **kw):
    return head(**kw) + amounts(recipe) + progress() + struct.pack('<?di', base, seconds, target)


def check(kind=8, item=0, fed=0.0, done=False, tech=0, count=50, prog=12):
    return struct.pack('<BBd?Bii', kind, item, fed, done, tech, count, prog)


def active(recipe=((QUARTZ, 5000.0),), delivered=((QUARTZ, 1250.0),), checks=(), expires=1_797_100_000.0, **kw):
    return (head(**kw) + uuid.UUID(UID).bytes + amounts(recipe) + amounts(delivered) + progress()
            + struct.pack('<ddidi', 1_797_000_000.0, expires, 2, 500_000.0, 3)
            + struct.pack('<?Bii', True, 1, 0, 0) + bytes([len(checks)]) + b''.join(checks) + b'\x00')


def totals(pairs):
    return bytes([len(pairs)]) + b''.join(struct.pack('<Bd', c, fed) for c, fed in pairs)


def frame(offers=(), actives=(), end=END, bonus=(False, 1_797_050_000.0, 3)):
    return (b'\x1c' + bytes([len(offers)]) + b''.join(offers) + bytes([len(actives)]) + b''.join(actives)
            + totals([(0, 12_345_600.0), (2, 100.0)]) + totals([(0, 500_000.0)])
            + struct.pack('<dd', BOUNDARY if end else 0.0, end) + struct.pack('<?di', *bonus))


class ParseContractsTest(unittest.TestCase):
    def test_hamma_maydonlar(self):
        b = frame([offer(), offer(company=1, project=13, template=27, recipe=(), base=False, seconds=0.0, target=1)],
                  [active(checks=(check(),))])
        st, end = contracts.parse_contracts(b)
        self.assertEqual(end, len(b))
        first, second = st['offers']
        self.assertEqual(first, {
            'company': 'Marex', 'project': 'CargoCatapult', 'template': 'PourFoundation', 'stageType': 1,
            'stageNumber': 3, 'recipe': [{'code': 'Quartz', 'qty': game_amount(QUARTZ, 5000.0)}], 'reward': 2500.0,
            'progressDelta': 1, 'progress': 4, 'cap': 10, 'x': -1200, 'y': 860, 'fromBaseStorage': True,
            'durationSeconds': 86400.0, 'objectiveTarget': 0,
        })
        self.assertEqual((second['company'], second['project'], second['template'], second['recipe']),
                         ('Valtera', 'SolarArray', 'ChildValteraProgram', []))
        c, = st['active']
        self.assertEqual(c['delivered'], [{'code': 'Quartz', 'qty': game_amount(QUARTZ, 1250.0)}])
        self.assertEqual((c['instanceId'], c['deliveredCount'], c['deliveredFed'], c['bonusCoef'], c['cancelRefund']),
                         (UID, 2, 5000.0, 3, 'Base'))
        self.assertEqual((c['acceptedAt'], c['expiresAt'], c['claimable']), (1_797_000_000.0, 1_797_100_000.0, False))
        self.assertEqual(c['checklist'], [{'kind': 'BuildCells', 'item': ITEMS[0], 'fed': 0.0, 'done': False,
                                           'tech': 0, 'count': 50, 'progress': 12}])
        self.assertEqual((st['totals'], st['mine']), ({'Marex': 123456.0, 'Clarion': 1.0}, {'Marex': 5000.0}))
        self.assertEqual((st['seasonBoundary'], st['seasonEnd']), (BOUNDARY, END))
        self.assertEqual((st['bonusAvailable'], st['bonusReadyAt'], st['bonusCoef']), (False, 1_797_050_000.0, 3))

    def test_yangi_kod_va_muddatsiz(self):
        st, _ = contracts.parse_contracts(frame([offer(project=60, template=99)], [active(expires=0.0)]))
        self.assertEqual((st['offers'][0]['project'], st['offers'][0]['template']), ('#60', '#99'))
        self.assertIsNone(st['active'][0]['expiresAt'])

    def test_uzoq_yoki_manfiy_muddat_xabarni_yiqitmaydi(self):
        for far in (0.0, -1.0, 4.95e9, 9e15, float('inf'), float('nan')):
            state, end = contracts.parse_contracts(b := frame([offer(seconds=far)], [active(expires=far)]))
            self.assertEqual(end, len(b))
            self.assertEqual((state['offers'][0]['durationSeconds'], state['active'][0]['expiresAt']), (0.0, None), far)
        self.assertEqual(contracts.parse_contracts(frame([offer(target=-1)]))[0]['offers'][0]['objectiveTarget'], 0)
        self.assertRaises(ParseError, contracts.parse_contracts, frame([offer(target=-2)]))

    def test_buzilgan_xabar(self):
        good = frame([offer()], [active()])
        for bad in (good[:-1], good[:40], b'\x1c\x7f' + good[2:], good[:1] + b'\x01' + b'\xff' * 60, b'\x1d' + good[1:]):
            with self.assertRaises((ParseError, struct.error)):
                contracts.parse_contracts(bad)
        self.assertIsNone(contracts.find_contracts(good[:-1]))


class FindContractsTest(unittest.TestCase):
    def test_boshida_va_boshqa_xabar_ichida(self):
        b = frame([offer()])
        want = contracts.parse_contracts(b)[0]
        self.assertEqual(contracts.find_contracts(b), want)
        self.assertEqual(contracts.find_contracts(b'\x02\x1c\x1c\x00' + b + b'\x03\x07'), want)

    def test_tasodifiy_moslik_olinmaydi(self):
        self.assertEqual(contracts.find_contracts(frame(end=0.0))['offers'], [])   # freym boshida — bo'sh ham haqiqiy
        self.assertIsNone(contracts.find_contracts(b'\x02' + frame(end=0.0)))
        self.assertIsNone(contracts.find_contracts(b'\x02' + b'\x1c\x00' * 5000))
        self.assertIsNone(contracts.find_contracts(b'\x2c' + frame([offer()])))    # xarita freymi
        self.assertIsNone(contracts.find_contracts(b''))


class Notify:
    def __init__(self):
        self.n = 0

    def notify(self, *_a, **_k):
        self.n += 1


class RecorderContractsTest(unittest.TestCase):
    CFG = {'url': 'https://sayt', 'token': 'erzm_x'}

    def setUp(self):
        self.db = market_db.connect(':memory:')
        self.addCleanup(self.db.close)

    def recorder(self):
        rec = Recorder(self.db, verbose=False, raw_dir=None)
        rec.pusher = Notify()
        return rec

    def test_o_zgarganda_saqlanadi_va_bir_marta_yuboriladi(self):
        rec = self.recorder()
        rec.on_contracts(frame([offer()], [active()]), 1_797_000_100.0)
        rec.on_contracts(frame([offer()], [active()]), 1_797_000_101.0)   # xuddi shu holat — tashlanadi
        self.assertEqual(rec.pusher.n, 1)
        with patch('site_sync.push', return_value={}) as push:
            self.assertTrue(site_sync.sync_contracts(self.db, self.CFG))
            self.assertFalse(site_sync.sync_contracts(self.db, self.CFG))
        (_, payload, path), _ = push.call_args
        self.assertEqual(path, '/api/market/contracts')
        self.assertEqual(payload['capturedAt'], '2026-12-11T14:41:40.000Z')
        self.assertEqual(payload['active'][0]['expiresAt'], '2026-12-12T18:26:40.000Z')
        self.assertEqual(payload['totals'], [{'company': 'Marex', 'fed': 123456.0}, {'company': 'Clarion', 'fed': 1.0}])
        self.assertEqual(len(payload['offers']), 1)
        # o'zgarmagan holat vaqti-vaqti bilan tasdiqlanadi; qayta ishga tushganda bazadan davom etadi
        again = self.recorder()
        again.on_contracts(frame([offer()], [active()]), 1_797_000_130.0)
        self.assertEqual(again.pusher.n, 0)
        again.on_contracts(frame([offer()], [active()]), 1_797_000_200.0)
        self.assertEqual(again.pusher.n, 1)

    def test_o_qilmagan_xabar_haqida_bir_marta_yoziladi(self):
        rec, out = self.recorder(), StringIO()
        with redirect_stdout(out):
            rec.on_contracts(b'\x1c\xff\xff', 1.0)
            rec.on_contracts(b'\x1c\xff\xff', 2.0)
        self.assertEqual(out.getvalue().count('o\'qilmadi'), 1)
        self.assertIsNone(market_db.get_meta(self.db, site_sync.CONTRACTS_META))

    def test_eski_saytda_keyin_qayta_urinadi(self):
        self.recorder().on_contracts(frame([offer()]), 1_797_000_100.0)
        with patch('site_sync.push', side_effect=site_sync.RetryLater('404')):
            self.assertRaises(site_sync.RetryLater, site_sync.sync_contracts, self.db, self.CFG)
        with patch('site_sync.push', return_value={}):
            self.assertTrue(site_sync.sync_contracts(self.db, self.CFG))


if __name__ == '__main__':
    unittest.main()

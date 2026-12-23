"""`site_sync` tarmoq va baza xatolariga chidamlilik testlari."""
from __future__ import annotations

import http.client
import io
import math
import os
import sqlite3
import struct
import tempfile
import time
import unittest
import urllib.error
from unittest.mock import MagicMock, patch

import erz_protocol
import market_db
import site_sync

_CFG = {'url': 'https://example.invalid', 'token': 'erzm_testtoken123'}


class _FakeResponse:
    def __init__(self, body: bytes):
        self._buf = io.BytesIO(body)

    def read(self, n: int = -1) -> bytes:
        return self._buf.read(n)

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


class PushResilienceTest(unittest.TestCase):
    def test_incomplete_read_becomes_retry_later(self):
        with patch('urllib.request.urlopen', side_effect=http.client.IncompleteRead(b'{"st')):
            with self.assertRaises(site_sync.RetryLater):
                site_sync.push(_CFG, {'a': 1})

    def test_invalid_json_and_non_dict_become_retry_later(self):
        for body in (b'<html>502 Bad Gateway</html>', b'null', b'[1, 2]'):
            with self.subTest(body=body):
                with patch('urllib.request.urlopen', return_value=_FakeResponse(body)):
                    with self.assertRaises(site_sync.RetryLater):
                        site_sync.push(_CFG, {'a': 1})

    def test_auth_error_even_when_error_body_read_fails(self):
        err = urllib.error.HTTPError(_CFG['url'], 401, 'Unauthorized', {}, None)
        err.read = MagicMock(side_effect=OSError('socket closed'))
        with patch('urllib.request.urlopen', side_effect=err):
            with self.assertRaises(site_sync.AuthError):
                site_sync.push(_CFG, {'a': 1})


class MapSyncTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.dir.name, 'market.sqlite3')

    def tearDown(self):
        self.dir.cleanup()

    @staticmethod
    def _save(db, x, unix, visible=1):
        market_db.save_map_chunk(db, x=x, y=2, terrain=bytes([24]) * 1024, visible=bytes([visible]) * 1024, unix=unix)
        db.commit()

    def test_each_chunk_keeps_its_own_time(self):
        db = market_db.connect(self.path)
        self._save(db, 1, 1_766_000_000.25)
        self._save(db, 2, 1_766_090_000.5)
        payload = site_sync.build_map_payload(market_db.pending_map_chunks(db, 100))
        db.close()
        times = [c['capturedAt'] for c in payload['chunks']]
        self.assertEqual(times, [site_sync._iso_utc(1_766_000_000.25), site_sync._iso_utc(1_766_090_000.5)])
        self.assertEqual(payload['capturedAt'], times[1])

    def test_old_database_resends_whole_map_once(self):
        db = market_db.connect(self.path)
        self._save(db, 1, 1_766_000_000.0)
        self._save(db, 2, 1_766_000_001.0)
        db.execute('UPDATE map_chunks SET pushed_unix = captured_unix')
        db.execute("DELETE FROM meta WHERE key = 'map_send'")      # yangilanishdan oldingi baza
        db.commit()
        db.close()

        db = market_db.connect(self.path)
        self.assertEqual(len(market_db.pending_map_chunks(db, 100)), 2)
        with patch('site_sync.push', return_value={}) as push:
            self.assertEqual(site_sync.sync_map(db, _CFG, log=lambda *_: None), 2)
        push.assert_called_once()
        db.close()

        db = market_db.connect(self.path)                          # keyingi ishga tushish — qaytarilmaydi
        self.assertEqual(market_db.pending_map_chunks(db, 100), [])
        db.close()


class PusherLoopResilienceTest(unittest.TestCase):
    def test_pusher_survives_sqlite_lock_and_unexpected_error(self):
        fake_db = MagicMock()
        pusher = site_sync.Pusher('ignored.sqlite3', _CFG)

        calls = 0

        def fake_sync_pending(_db, _cfg):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise sqlite3.OperationalError('database is locked')
            if calls == 2:
                raise RuntimeError('unexpected json shape')
            pusher.stopped = True
            return (1, 0)

        # wait() darhol qaytishi va wake.set() kutmasligi uchun
        pusher.wake.wait = MagicMock(return_value=True)

        with patch('site_sync.market_db.connect', return_value=fake_db), \
             patch('site_sync.sync_pending', side_effect=fake_sync_pending), \
             patch('site_sync.sync_storages', return_value=0), \
             patch('site_sync.sync_map', return_value=0), \
             patch('site_sync.sync_tracks', return_value=0), \
             patch('site_sync.sync_seen', return_value=0), \
             patch('builtins.print'):
            pusher.run()

        self.assertEqual(calls, 3)
        self.assertEqual(fake_db.rollback.call_count, 2)


class LivePusherLoopResilienceTest(unittest.TestCase):
    def test_live_pusher_survives_unexpected_error_and_recovers(self):
        live = site_sync.LivePusher(_CFG)
        now = time.time()
        live.update('bot-1', now, 100, 200, 'Bot 0')

        calls = 0

        def fake_push(_cfg, _payload, _path, timeout=None):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise RuntimeError('transient glitch')
            live.stopped = True
            return {'ok': True}

        with patch('site_sync.time.sleep', return_value=None), \
             patch('site_sync.push', side_effect=fake_push), \
             patch('builtins.print'):
            live.run()

        self.assertEqual(calls, 2)
        self.assertFalse(live._failing)
        self.assertIn('bot-1', live._sent)


class WalletTrackingTest(unittest.TestCase):
    def test_parse_user_inventory_valid_and_invalid(self):
        frame = bytes([erz_protocol.TYPE_USER_INVENTORY]) + struct.pack('<3d', 814692.0, 0.0, 0.0)
        self.assertEqual(erz_protocol.parse_user_inventory(frame), {'fed': 8146.92, 'cred': 0.0, 'erzc': 0.0})

        multi = frame + b'\x16rest_payload'
        self.assertEqual(erz_protocol.parse_user_inventory(multi)['fed'], 8146.92)

        self.assertIsNone(erz_protocol.parse_user_inventory(frame[:-1]))
        self.assertIsNone(erz_protocol.parse_user_inventory(b'\x16' + frame[1:]))
        neg = bytes([erz_protocol.TYPE_USER_INVENTORY]) + struct.pack('<3d', -10.0, 0.0, 0.0)
        self.assertIsNone(erz_protocol.parse_user_inventory(neg))
        nan = bytes([erz_protocol.TYPE_USER_INVENTORY]) + struct.pack('<3d', math.nan, 0.0, 0.0)
        self.assertIsNone(erz_protocol.parse_user_inventory(nan))

    def test_live_pusher_wallet_baseline_settle_and_zero_bots(self):
        live = site_sync.LivePusher(_CFG)
        t0 = 1_700_000_000.0
        live.update_wallet(t0, 15156.68)
        self.assertEqual(live.due_wallet(t0), {'fed': 15156.68, 't': int(round(t0 * 1000))})

        live.mark_wallet_sent(15156.68)
        self.assertIsNone(live.due_wallet(t0))

        # Yangilanish 2 soniyalik settle oynasida kutiladi, keyin ketadi
        live.update_wallet(t0 + 0.5, 21340.34)
        self.assertIsNone(live.due_wallet(t0 + 1.0))
        self.assertEqual(live.due_wallet(t0 + 2.6), {'fed': 21340.34, 't': int(round((t0 + 0.5) * 1000))})

        # Bots bo'lmasa ham LivePusher.run() balansni yuboradi
        live2 = site_sync.LivePusher(_CFG)
        live2.update_wallet(t0, 5000.0)
        pushed = []

        def fake_push(_cfg, payload, path, timeout=None):
            pushed.append((path, payload))
            live2.stopped = True
            return {'status': 'baseline', 'delta': 0.0}

        with patch('site_sync.time.sleep', return_value=None), \
             patch('site_sync.time.time', return_value=t0 + 0.1), \
             patch('site_sync.push', side_effect=fake_push), \
             patch('builtins.print'):
            live2.run()

        self.assertEqual(pushed, [(site_sync.WALLET_PATH, {'fed': 5000.0, 't': int(round(t0 * 1000))})])
        self.assertEqual(live2._wallet_sent, 5000.0)


if __name__ == '__main__':
    unittest.main()

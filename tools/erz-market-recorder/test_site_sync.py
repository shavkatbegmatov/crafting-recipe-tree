"""`site_sync` tarmoq va baza xatolariga chidamlilik testlari."""
from __future__ import annotations

import http.client
import io
import sqlite3
import time
import unittest
import urllib.error
from unittest.mock import MagicMock, patch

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


if __name__ == '__main__':
    unittest.main()

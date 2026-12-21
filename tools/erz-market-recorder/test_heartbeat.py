"""Recorder holati (heartbeat): o'yin ulanishini aniqlash va saytga yuboriladigan ma'lumot testlari."""
from __future__ import annotations

import socket
import struct
import unittest
from unittest.mock import patch

import erz_capture
import site_sync

_CFG = {'url': 'https://example.invalid', 'token': 'erzm_testtoken123'}
_GAME = erz_capture.DEFAULT_SERVERS[0]


def _row(state: int, remote: str, lport: int = 50000, rport: int = 443) -> bytes:
    laddr = struct.unpack('<I', socket.inet_aton('192.168.1.10'))[0]
    raddr = struct.unpack('<I', socket.inet_aton(remote))[0]
    return struct.pack('<IIIII', state, laddr, socket.htons(lport), raddr, socket.htons(rport))


def _table(*rows: bytes) -> bytes:
    return struct.pack('<I', len(rows)) + b''.join(rows)


def _ip_packet(src: str, dst: str = '192.168.1.10') -> bytes:
    tcp = struct.pack('>HHIIBBHHH', 443, 50000, 1000, 0, 5 << 4, 0x10, 65535, 0, 0)
    total = 20 + len(tcp)
    ip = struct.pack('>BBHHHBBH4s4s', 0x45, 0, total, 0, 0, 64, 6, 0,
                     socket.inet_aton(src), socket.inet_aton(dst))
    return ip + tcp


class GameConnectedTest(unittest.TestCase):
    def test_established_connection_to_game_server(self):
        buf = _table(_row(5, '8.8.8.8'), _row(5, _GAME))
        self.assertIs(erz_capture.game_connected(table=lambda: buf), True)

    def test_only_closed_or_other_connections(self):
        # TIME_WAIT (11) — o'yin yopilgan, ulanish hali jadvalda
        buf = _table(_row(11, _GAME), _row(5, '8.8.8.8'))
        self.assertIs(erz_capture.game_connected(table=lambda: buf), False)
        self.assertIs(erz_capture.game_connected(table=lambda: _table()), False)

    def test_unknown_when_table_unavailable(self):
        self.assertIsNone(erz_capture.game_connected(table=lambda: None))

        def broken():
            raise OSError('iphlpapi')
        self.assertIsNone(erz_capture.game_connected(table=broken))

    def test_truncated_table_is_safe(self):
        buf = _table(_row(5, _GAME))[:-4]   # oxirgi qator to'liq emas
        self.assertEqual(erz_capture.parse_tcp_table(buf), [])
        self.assertEqual(erz_capture.parse_tcp_table(b''), [])


class DemuxLastPacketTest(unittest.TestCase):
    def test_only_game_server_packets_count(self):
        d = erz_capture.Demux([_GAME], lambda _f, _t: None)
        self.assertIsNone(d.last_packet)
        d.ip_packet(_ip_packet('8.8.8.8'), 100.0)
        self.assertIsNone(d.last_packet)
        d.ip_packet(_ip_packet(_GAME), 105.0)
        self.assertEqual(d.last_packet, 105.0)


class HeartbeatPayloadTest(unittest.TestCase):
    def _hb(self, last=None, connected=True, started=1000.0):
        state = {'last': last}
        hb = site_sync.HeartbeatPusher(_CFG, last_packet=lambda: state['last'],
                                       game_connected=lambda: connected, clock=lambda: started)
        return hb, state

    def test_packet_age_and_connection(self):
        hb, _ = self._hb(last=1500.0)
        p = hb.payload(1620.0)
        self.assertEqual(p['lastPacketAgo'], 120)
        self.assertIs(p['gameConnected'], True)
        self.assertIs(p['packetsSeen'], True)
        self.assertTrue(p['startedAt'].endswith('Z'))

    def test_without_packets_age_counts_from_start(self):
        hb, _ = self._hb(last=None, connected=False)
        p = hb.payload(1600.0)
        self.assertEqual(p['lastPacketAgo'], 600)
        self.assertIs(p['packetsSeen'], False)
        self.assertIs(p['gameConnected'], False)

    def test_connection_check_error_sends_unknown(self):
        def boom():
            raise RuntimeError('x')
        hb = site_sync.HeartbeatPusher(_CFG, last_packet=lambda: None, game_connected=boom, clock=lambda: 0.0)
        self.assertIsNone(hb.payload(10.0)['gameConnected'])


class HeartbeatSendTest(unittest.TestCase):
    def _hb(self):
        return site_sync.HeartbeatPusher(_CFG, last_packet=lambda: 1000.0,
                                         game_connected=lambda: True, clock=lambda: 1000.0)

    def test_sends_to_heartbeat_endpoint(self):
        hb = self._hb()
        with patch('site_sync.push', return_value={'ok': True}) as push:
            self.assertTrue(hb.send_once(1030.0))
        args = push.call_args
        self.assertEqual(args.args[2], site_sync.HEARTBEAT_PATH)
        self.assertEqual(args.args[1]['lastPacketAgo'], 30)

    def test_auth_error_stops_and_retry_continues(self):
        hb = self._hb()
        with patch('site_sync.push', side_effect=site_sync.RetryLater('HTTP 404')):
            self.assertTrue(hb.send_once(1030.0))
        with patch('site_sync.push', side_effect=site_sync.AuthError('HTTP 401')):
            self.assertFalse(hb.send_once(1090.0))

    def test_local_stall_warning_logged_once(self):
        hb = self._hb()
        with patch('site_sync.push', return_value={'ok': True}), patch('builtins.print') as out:
            hb.send_once(1000.0 + site_sync.LOCAL_STALL_WARN)
            hb.send_once(1000.0 + site_sync.LOCAL_STALL_WARN + 60)
        self.assertEqual(out.call_count, 1)
        self.assertIn("trafigi ko'rinmayapti", out.call_args.args[0])


if __name__ == '__main__':
    unittest.main()

"""`erz_capture.sniff`: tarmoq kartasi o'zgarsa yoki socket buzilsa qayta ochish testlari."""
from __future__ import annotations

import socket
import unittest

import erz_capture

TIMEOUT = 'timeout'
BROKEN = 'broken'


class _Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self) -> float:
        return self.t

    def sleep(self, sec: float):
        self.t += sec


class _FakeSock:
    """`recv` har chaqiruvda 1 soniya o'tkazadi (haqiqiy socket timeout'i kabi)."""

    def __init__(self, ip: str, script: list, clock: _Clock):
        self.ip = ip
        self.script = script
        self.clock = clock
        self.closed = False

    def recv(self, _n: int) -> bytes:
        self.clock.t += 1.0
        item = self.script.pop(0) if self.script else TIMEOUT
        if item == TIMEOUT:
            raise socket.timeout()
        if item == BROKEN:
            raise OSError(10050, 'network is down')
        return item


class _Net:
    """Soxta tarmoq: joriy karta manzili va har ochilgan socket uchun stsenariy."""

    def __init__(self, clock: _Clock, ip: str = '10.0.0.5'):
        self.clock = clock
        self.ip: str | None = ip
        self.scripts: dict[str, list] = {}
        self.opened: list[_FakeSock] = []
        self.open_errors = 0
        self.rebinds: list[tuple[str | None, str]] = []

    def route(self, _server: str) -> str:
        if self.ip is None:
            raise OSError(10051, 'network is unreachable')
        return self.ip

    def opener(self, ip: str) -> _FakeSock:
        if self.open_errors:
            self.open_errors -= 1
            raise OSError(10049, 'address not available')
        s = _FakeSock(ip, self.scripts.setdefault(ip, []), self.clock)
        self.opened.append(s)
        return s

    @staticmethod
    def closer(s: _FakeSock):
        s.closed = True

    def sniff(self, check_every: float = 15.0):
        return erz_capture.sniff(
            ('1.2.3.4',), on_rebind=lambda old, new: self.rebinds.append((old, new)),
            route=self.route, opener=self.opener, closer=self.closer,
            clock=self.clock, sleep=self.clock.sleep, check_every=check_every)


class SniffRebindTest(unittest.TestCase):
    def setUp(self):
        self.clock = _Clock()
        self.net = _Net(self.clock)

    def test_karta_o_zgarsa_yangisida_qayta_ochiladi(self):
        self.net.scripts['10.0.0.5'] = [b'a']
        self.net.scripts['192.168.1.10'] = [b'b']
        gen = self.net.sniff()
        self.assertEqual(next(gen)[0], b'a')
        self.net.ip = '192.168.1.10'  # masalan, kabel uzildi — o'yin endi Wi-Fi orqali
        self.assertEqual(next(gen)[0], b'b')
        old, new = self.net.opened
        self.assertTrue(old.closed)
        self.assertEqual(new.ip, '192.168.1.10')
        self.assertEqual(self.net.rebinds, [(None, '10.0.0.5'), ('10.0.0.5', '192.168.1.10')])
        # Tekshiruv oralig'idan kechikmagan
        self.assertLessEqual(self.clock.t, 1 + 15 + 1)
        gen.close()
        self.assertTrue(new.closed)

    def test_karta_o_zgarmasa_socket_qoladi(self):
        self.net.scripts['10.0.0.5'] = [TIMEOUT] * 100 + [b'x']
        gen = self.net.sniff()
        self.assertEqual(next(gen)[0], b'x')
        self.assertEqual(len(self.net.opened), 1)
        self.assertEqual(self.net.rebinds, [(None, '10.0.0.5')])
        gen.close()

    def test_tarmoq_yo_q_bo_lsa_joriy_socket_qoladi(self):
        self.net.scripts['10.0.0.5'] = [b'a'] + [TIMEOUT] * 40 + [b'x']
        gen = self.net.sniff()
        self.assertEqual(next(gen)[0], b'a')
        self.net.ip = None
        self.assertEqual(next(gen)[0], b'x')
        self.assertEqual(len(self.net.opened), 1)
        gen.close()

    def test_socket_buzilsa_shu_kartada_qayta_ochiladi(self):
        # Avval yaxshi ishlab (oraliqdan uzoq), keyin buziladi
        self.net.scripts['10.0.0.5'] = [TIMEOUT] * 20 + [BROKEN]
        gen = self.net.sniff()
        self.net.scripts['10.0.0.5'].append(b'qayta')
        self.assertEqual(next(gen)[0], b'qayta')
        self.assertEqual(len(self.net.opened), 2)
        self.assertTrue(self.net.opened[0].closed)
        self.assertEqual(self.net.rebinds[-1], ('10.0.0.5', '10.0.0.5'))
        gen.close()

    def test_darhol_buzilaversa_log_to_lmaydi(self):
        # Har ochilgan socket darhol buziladi — qayta ochish har 15 soniyadan tez bo'lmasin
        self.net.scripts['10.0.0.5'] = _BrokenScript(self.clock)
        gen = self.net.sniff()
        with self.assertRaises(_Stop):
            next(gen)
        # 300 soniyada 15 soniyalik oraliq bilan ~20 ta qayta ochish, sekundiga bitta emas
        self.assertLessEqual(len(self.net.rebinds), 300 / 15 + 2)
        self.assertGreaterEqual(len(self.net.rebinds), 10)

    def test_yangi_karta_tayyor_bo_lmasa_keyinroq_yana_urinadi(self):
        self.net.scripts['10.0.0.5'] = [b'a']
        self.net.scripts['192.168.1.10'] = [b'b']
        gen = self.net.sniff()
        self.assertEqual(next(gen)[0], b'a')
        self.net.ip = '192.168.1.10'
        self.net.open_errors = 2
        self.assertEqual(next(gen)[0], b'b')
        # Ikki marta 15 soniyalik oraliqda urinib, uchinchisida ochiladi
        self.assertGreaterEqual(self.clock.t, 45)
        self.assertEqual(self.net.rebinds[-1], ('10.0.0.5', '192.168.1.10'))
        self.assertTrue(self.net.opened[0].closed)
        gen.close()

    def test_birinchi_ochilish_xatosi_chaqiruvchiga_o_tadi(self):
        def deny(_ip):
            raise PermissionError(10013, 'access denied')
        gen = erz_capture.sniff(('1.2.3.4',), route=self.net.route, opener=deny,
                                closer=self.net.closer, clock=self.clock, sleep=self.clock.sleep)
        with self.assertRaises(PermissionError):
            next(gen)


class _Stop(Exception):
    pass


class _BrokenScript(list):
    """Har `recv` — buzilgan socket; soat 300 soniyadan o'tgach testni to'xtatadi."""

    def __init__(self, clock: _Clock):
        super().__init__()
        self.clock = clock

    def __bool__(self):
        return True

    def pop(self, _i=-1):
        if self.clock.t > 300:
            raise _Stop()
        return BROKEN


if __name__ == '__main__':
    unittest.main()

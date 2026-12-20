"""O'yinga kirishdagi (SCInitGameplay) bot ro'yxati: barcha botlar joyi va telemetriyasi."""
from __future__ import annotations

import struct
import unittest
import uuid

import erz_protocol as ep
import market_db
from recorder import Recorder

BOTS = [str(uuid.UUID(f'{i:08x}-1111-4111-8111-111111111111')) for i in range(1, 6)]
FOREIGN = '99999999-2222-4222-8222-222222222222'


def _name(s: str) -> bytes:
    raw = s.encode('utf-8')
    return bytes([len(raw)]) + raw


def entry(bot: str, x: int, y: int, *, flag: int = 1, energy: float = 500_000.0, cargo: float = 123_456.0,
          base: tuple[str, str, str] | None = None, queue: int = 0) -> bytes:
    """Ro'yxat yozuvi: uuid | bayroq | x | y | baza? | korpus, energiya, yuk | dastur? | navbat."""
    out = uuid.UUID(bot).bytes + bytes([flag]) + struct.pack('<ii', x, y)
    if base:
        base_id, name_en, name_ru = base
        out += b'\x01' + uuid.UUID(base_id).bytes + _name(name_en) + b'\x01' + _name(name_ru)
    else:
        out += b'\x00'
    out += struct.pack('<3d', 319.0, energy, cargo) + b'\x00' + struct.pack('<I', queue)
    return out


def init_frame(entries: list[bytes], count: int | None = None) -> bytes:
    """8-freym: oldida va ortida boshqa ma'lumot, o'rtasida `u8 n | n × yozuv`."""
    n = len(entries) if count is None else count
    head = b'\x08' + b'\x00' * 40 + struct.pack('<d', 1.0) + b'\x40'
    return head + bytes([n]) + b''.join(entries) + b'\x00' * 30


class FindInitBotStatesTest(unittest.TestCase):
    def test_hamma_botlar_joyi_bilan_bayroq_0_bo_lsa_ham(self):
        frame = init_frame([
            entry(BOTS[0], 5432, 21866),
            entry(BOTS[1], 2634, 3215, flag=0, energy=0.0, cargo=216_600.0),
            entry(BOTS[2], 5717, 25965, flag=0),
        ])
        states = {s['bot_id']: s for s in ep.find_init_bot_states(frame, set(BOTS))}
        self.assertEqual(set(states), set(BOTS[:3]))
        self.assertEqual(states[BOTS[0]]['pos'], (5432, 21866))
        self.assertEqual(states[BOTS[1]]['pos'], (2634, 3215))
        self.assertEqual(states[BOTS[1]]['energy'], 0.0)
        self.assertEqual(states[BOTS[1]]['cargo_kg'], 2166.0)
        self.assertEqual(states[BOTS[2]]['pos'], (5717, 25965))

    def test_bazadagi_bot_nomi_bilan(self):
        base = ('70a05000-0000-4000-8000-000000000011', 'Corda South Transit', 'Южный транзит Корды')
        frame = init_frame([entry(BOTS[0], 100, 200, base=base), entry(BOTS[1], 300, 400)])
        states = {s['bot_id']: s for s in ep.find_init_bot_states(frame, set(BOTS))}
        self.assertEqual(states[BOTS[0]]['base_name'], 'Южный транзит Корды')
        self.assertEqual(states[BOTS[1]]['pos'], (300, 400))

    def test_faqat_o_z_botlari(self):
        frame = init_frame([entry(BOTS[0], 10, 20), entry(FOREIGN, 30, 40)])
        states = ep.find_init_bot_states(frame, {BOTS[0]})
        self.assertEqual([s['bot_id'] for s in states], [BOTS[0]])

    def test_chala_ro_yxat_olinmaydi(self):
        # sanoq 3, lekin yozuvlar 2 ta — bu bot ro'yxati emas
        frame = init_frame([entry(BOTS[0], 10, 20), entry(BOTS[1], 30, 40)], count=3)
        self.assertEqual(ep.find_init_bot_states(frame, set(BOTS)), [])

    def test_boshqa_freym_turi_va_bo_sh_holatlar(self):
        body = init_frame([entry(BOTS[0], 10, 20)])
        self.assertEqual(ep.find_init_bot_states(b'\x16' + body[1:], set(BOTS)), [])
        self.assertEqual(ep.find_init_bot_states(body, set()), [])
        self.assertEqual(ep.find_init_bot_states(b'', set(BOTS)), [])

    def test_nom_yozuvi_ro_yxat_deb_olinmaydi(self):
        # qazish tarixidagi kabi `uuid | uzunlik | nom` — bayroq 0/1 emas
        frame = b'\x08' + b'\x00' * 20 + b'\x05' + uuid.UUID(BOTS[0]).bytes + _name('Bot 0') + b'\x00' * 80
        self.assertEqual(ep.find_init_bot_states(frame, set(BOTS)), [])


class _FakeLive:
    def __init__(self):
        self.updates: dict[str, tuple] = {}

    def add_points(self, points):
        pass

    def update(self, bot_id, ts, x, y, name=None, status=None):
        self.updates[bot_id] = (x, y, name, status)

    def add_deals(self, *a, **k):
        pass


class RecorderInitBotsTest(unittest.TestCase):
    def test_kirishda_hamma_botlar_saytga_ketadi(self):
        db = market_db.connect(':memory:')
        self.addCleanup(db.close)
        for i, bot in enumerate(BOTS[:3]):
            market_db.mark_own_bot(db, bot, 1.0)
            market_db.set_bot_name(db, bot, f'Bot {i}', 1.0)
        live = _FakeLive()
        rec = Recorder(db, verbose=False, raw_dir=None, live=live)
        frame = init_frame([
            entry(BOTS[0], 5432, 21866),
            entry(BOTS[1], 2634, 3215, flag=0, energy=0.0),
            entry(BOTS[2], 5717, 25965, flag=0),
        ])
        rec.on_bot_frame(frame, 1_800_000_000.0)
        self.assertEqual(set(live.updates), set(BOTS[:3]))
        x, y, name, status = live.updates[BOTS[1]]
        self.assertEqual((x, y, name), (2634, 3215, 'Bot 1'))
        self.assertEqual(status['energy'], 0.0)
        # yo'lga ham yoziladi (saytda oxirgi joy va "qachon ko'rilgan")
        self.assertEqual(rec.tracks.current(BOTS[2])[1:], (5717, 25965))


if __name__ == '__main__':
    unittest.main()

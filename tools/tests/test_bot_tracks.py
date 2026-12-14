import os
import struct
import sys
import unittest
import uuid

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'erz-market-recorder')))

import bot_tracks  # noqa: E402
import erz_protocol  # noqa: E402
import site_sync  # noqa: E402


def _uid(n: int) -> tuple[str, bytes]:
    b = bytearray(16)
    b[0] = n
    b[6] = 0x40 | (n & 0x0F)
    b[8] = 0x80 | (n & 0x3F)
    raw = bytes(b)
    return str(uuid.UUID(bytes=raw)), raw


def _patch_entry(
    raw_uid: bytes,
    pos: tuple[int, int] | None,
    m: int = 0,
    m_extra: bytes = b'',
    k: int = 0,
    k_extra: bytes = b'',
) -> bytes:
    buf = bytearray(raw_uid)
    if pos is None:
        buf.append(0)
    else:
        buf.append(1)
        buf += struct.pack('<ii', pos[0], pos[1])
    buf.append(m)
    buf += m_extra
    buf += struct.pack('<3d', 1.0, 2.0, 3.0)
    buf.append(k)
    buf += k_extra
    buf += struct.pack('<I', 0)
    return bytes(buf)


def _patch_entry_full(
    raw_uid: bytes,
    pos: tuple[int, int] | None,
    *,
    base: tuple[bytes, str, str | None] | None = None,
    hull: float = 319.0,
    energy: float = 500000.0,
    cargo_raw: float = 12345.0,
    program_uid: bytes | None = None,
    queue_len: int = 0,
) -> bytes:
    buf = bytearray(raw_uid)
    if pos is None:
        buf.append(0)
    else:
        buf.append(1)
        buf += struct.pack('<ii', pos[0], pos[1])
    if base is None:
        buf.append(0)
    else:
        buid, name_en, name_ru = base
        buf.append(1)
        buf += buid
        en_b = name_en.encode('utf-8')
        buf.append(len(en_b))
        buf += en_b
        if name_ru is None:
            buf.append(0)
        else:
            ru_b = name_ru.encode('utf-8')
            buf.append(1)
            buf.append(len(ru_b))
            buf += ru_b
    buf += struct.pack('<3d', hull, energy, cargo_raw)
    if program_uid is None:
        buf.append(0)
    else:
        buf.append(1)
        buf += program_uid
    buf += struct.pack('<I', queue_len)
    return bytes(buf)


class TestErzProtocolBotPatch(unittest.TestCase):
    def test_decodes_telemetry_fields_with_base_and_program(self):
        b0, u0 = _uid(20)
        b1, u1 = _uid(21)
        base_id, raw_base = _uid(30)
        _, raw_prog = _uid(31)

        frame = bytearray([75, erz_protocol.TYPE_BOT_DYNAMIC_PATCH, 2])
        frame += _patch_entry_full(
            u0, (2614, 3069),
            base=(raw_base, 'Carpo Marex Hub', 'Хаб «Марекс», Карпо'),
            hull=319.0, energy=698023.2, cargo_raw=23787.0,
            program_uid=None, queue_len=0,
        )
        frame += _patch_entry_full(
            u1, (4803, 19696),
            base=None,
            hull=318.0, energy=0.0, cargo_raw=614338.0,
            program_uid=raw_prog, queue_len=42,
        )

        states = erz_protocol.find_bot_states(bytes(frame))
        self.assertEqual(len(states), 2)
        self.assertEqual(states[0], {
            'bot_id': b0,
            'pos': (2614, 3069),
            'base_id': base_id,
            'base_name': 'Хаб «Марекс», Карпо',
            'hull': 319.0,
            'energy': 698023.2,
            'cargo_kg': 237.87,
            'has_program': False,
            'queue_len': 0,
        })
        self.assertEqual(states[1], {
            'bot_id': b1,
            'pos': (4803, 19696),
            'base_id': None,
            'base_name': None,
            'hull': 318.0,
            'energy': 0.0,
            'cargo_kg': 6143.38,
            'has_program': True,
            'queue_len': 42,
        })

    def test_find_bot_inventories_full_and_partial(self):
        b_known, u_known = _uid(40)
        b_unknown, u_unknown = _uid(41)
        alumite_id = erz_protocol.ITEM_ID['Alumite']
        quartz_id = erz_protocol.ITEM_ID['Quartz']

        full_vals = bytearray([len(erz_protocol.ITEMS)])
        for idx in range(len(erz_protocol.ITEMS)):
            val = 235332.0 if idx == alumite_id else 0.0
            full_vals += struct.pack('<d', val)

        part_vals = bytearray([1, quartz_id]) + struct.pack('<d', 85342.0)

        frame = (
            bytes([22, erz_protocol.TYPE_BOT_INVENTORY]) + u_unknown + bytes([erz_protocol.INV_FULL]) + bytes(full_vals)
            + bytes([erz_protocol.TYPE_BOT_INVENTORY]) + u_unknown + bytes([erz_protocol.INV_PARTIAL]) + bytes(part_vals)
            + bytes([erz_protocol.TYPE_BOT_INVENTORY]) + u_known + bytes([erz_protocol.INV_PARTIAL]) + bytes(part_vals)
        )
        invs = erz_protocol.find_bot_inventories(frame, {b_known})
        self.assertEqual(invs, [
            {'bot_id': b_unknown, 'patch': False, 'items': {'Alumite': 2353.32}},
            {'bot_id': b_known, 'patch': True, 'items': {'Quartz': 853.42}},
        ])

    def test_recovers_after_missing_pos_and_nonzero_flags(self):
        b0, u0 = _uid(1)
        b1, u1 = _uid(2)
        b2, u2 = _uid(3)
        b3, u3 = _uid(4)
        b4, u4 = _uid(5)

        frame = bytearray([75, erz_protocol.TYPE_BOT_DYNAMIC_PATCH, 5])
        frame += _patch_entry(u0, None)
        frame += _patch_entry(u1, (100, 200), m=1, m_extra=b'\x05\x06\x07\x08')
        frame += _patch_entry(u2, (300, 400), k=1, k_extra=b'\xaa\xbb\xcc\xdd\xee\xff')
        frame += _patch_entry(u3, (500, 600))
        frame += _patch_entry(u4, (700, 800))

        positions = erz_protocol.find_bot_positions(bytes(frame))
        self.assertEqual(
            positions,
            [(b1, 100, 200), (b2, 300, 400), (b3, 500, 600), (b4, 700, 800)],
        )
        self.assertEqual(erz_protocol.own_bot_ids(bytes(frame)), {b0, b1, b2, b3, b4})

    def test_ignores_bot_move_event_as_patch(self):
        _, u0 = _uid(9)
        move = bytearray([4, 0]) + u0 + struct.pack('<8i', 10, 20, 3, 3, 11, 20, 3, 3) + struct.pack('<f', 0.1)
        frame = bytes([erz_protocol.TYPE_BOT_DYNAMIC_PATCH, 1]) + move
        self.assertEqual(erz_protocol.find_bot_positions(frame), [])

    def test_find_bot_moves_returns_center_for_3x3_and_1x1(self):
        b0, u0 = _uid(10)
        b1, u1 = _uid(11)
        m3 = bytearray([4, 0]) + u0 + struct.pack('<8i', 4779, 19522, 3, 3, 4779, 19521, 3, 3) + struct.pack('<f', 0.06)
        m1 = bytearray([4, 0]) + u1 + struct.pack('<8i', 100, 200, 1, 1, 101, 200, 1, 1) + struct.pack('<f', 0.06)
        frame = bytes([44]) + m3 + m1
        self.assertEqual(
            erz_protocol.find_bot_moves(frame),
            [(b0, 4780, 19523, 4780, 19522), (b1, 100, 200, 101, 200)],
        )

    def test_3x3_moves_and_1hz_patch_produce_straight_line_without_spikes(self):
        b0, u0 = _uid(12)
        tb = bot_tracks.TrackBuilder()
        pts = []
        t = 1000.0
        for y0 in range(19522, 19510, -1):
            move_frame = bytes([44, 4, 0]) + u0 + struct.pack('<8i', 4779, y0, 3, 3, 4779, y0 - 1, 3, 3) + struct.pack('<f', 0.06)
            for bot_id, x0, cy0, x1, cy1 in erz_protocol.find_bot_moves(move_frame):
                pts += tb.add(bot_id, t, x0, cy0, x1, cy1)
            if y0 % 5 == 0:
                # 1 Hz patch at exact center (and once lagged by 1 cell behind)
                lag = 1 if y0 == 19515 else 0
                patch_frame = bytes([75, erz_protocol.TYPE_BOT_DYNAMIC_PATCH, 1]) + _patch_entry(u0, (4780, y0 - 1 + 1 + lag))
                for bot_id, px, py in erz_protocol.find_bot_positions(patch_frame):
                    pts += tb.observe(bot_id, t + 0.02, px, py)
            t += 0.1
        pts += tb.flush(final=True)

        self.assertEqual(
            [(p[2], p[3]) for p in pts],
            [(4780, 19523), (4780, 19511)],
        )


class TestTrackBuilder(unittest.TestCase):
    def test_preserves_90_deg_corner_180_turnaround_and_1_cell_jog(self):
        tb = bot_tracks.TrackBuilder()
        t = 1000.0
        pts = []
        # 90-degree corner at (3, 0)
        for x in range(3):
            pts += tb.add('b1', t, x, 0, x + 1, 0)
            t += 0.1
        # 1-cell sideways jog at (3, 0) -> (3, 1) -> (6, 1)
        pts += tb.add('b1', t, 3, 0, 3, 1)
        t += 0.1
        for x in range(3, 6):
            pts += tb.add('b1', t, x, 1, x + 1, 1)
            t += 0.1
        # 180-degree turnaround at (6, 1) -> (4, 1)
        pts += tb.add('b1', t, 6, 1, 5, 1)
        t += 0.1
        pts += tb.add('b1', t, 5, 1, 4, 1)
        pts += tb.flush(final=True)

        coords = [(x, y) for _, _, x, y, _ in pts]
        self.assertEqual(coords, [(0, 0), (3, 0), (3, 1), (6, 1), (4, 1)])

    def test_bankers_rounding_monotonic_ms(self):
        tb = bot_tracks.TrackBuilder()
        # 1000.0015 -> 1000001.5 (round() -> 1000002), 1000.0025 -> 1000002.5 (round() -> 1000002!)
        pts = []
        pts += tb.observe('b1', 1000.0015, 0, 0)
        pts += tb.observe('b1', 1000.0025, 1, 0)
        pts += tb.observe('b1', 1000.0035, 1, 1)
        pts += tb.flush(final=True)
        ms = [int(round(p[1] * 1000)) for p in pts]
        self.assertEqual(len(ms), len(set(ms)))
        self.assertEqual(ms, sorted(ms))

    def test_order_moves_across_chunk_boundary(self):
        steps = [(2, 0, 3, 0), (0, 0, 1, 0), (1, 0, 2, 0)]
        self.assertEqual(
            bot_tracks.order_moves(steps, (0, 0)),
            [(0, 0, 1, 0), (1, 0, 2, 0), (2, 0, 3, 0)],
        )
        self.assertEqual(
            bot_tracks.order_moves(steps, None),
            [(0, 0, 1, 0), (1, 0, 2, 0), (2, 0, 3, 0)],
        )

    def test_stale_patch_ignored_during_live_moves(self):
        tb = bot_tracks.TrackBuilder()
        pts = []
        pts += tb.add('b1', 100.0, 10, 10, 11, 10)
        pts += tb.add('b1', 100.2, 11, 10, 12, 10)
        # Lagged 1 Hz patch reports (11, 10) at 100.3
        pts += tb.observe('b1', 100.3, 11, 10)
        self.assertEqual(tb.current('b1')[1:], (12, 10))
        pts += tb.flush(final=True)
        self.assertEqual([(p[2], p[3]) for p in pts], [(10, 10), (12, 10)])

    def test_pause_and_jump_vs_jitter(self):
        tb = bot_tracks.TrackBuilder()
        pts = []
        pts += tb.observe('b1', 10.0, 0, 0)
        pts += tb.observe('b1', 16.0, 0, 0)   # 6s pause
        pts += tb.observe('b1', 16.5, 25, 0)  # jitter / fast jet: 25 <= 35*0.5 + 30
        pts += tb.observe('b1', 17.5, 500, 0) # true teleport -> seg=1
        pts += tb.flush(final=True)

        self.assertEqual([p[4] for p in pts], [1, 0, 0, 1])
        self.assertEqual([(p[2], p[3]) for p in pts], [(0, 0), (0, 0), (25, 0), (500, 0)])


class TestLivePusher(unittest.TestCase):
    def test_due_includes_turning_points_and_mark_sent_keeps_concurrent_points(self):
        lp = site_sync.LivePusher({'url': 'http://localhost', 'token': 'erzm_test'})
        lp.add_points([
            ('b1', 100.0, 0, 0, 1),
            ('b1', 100.4, 10, 0, 0),
        ])
        lp.update('b1', 100.8, 10, 5, 'Bot 2')
        due = lp.due(101.0)
        self.assertEqual(len(due), 1)
        self.assertEqual(due[0]['x'], 10)
        self.assertEqual(due[0]['y'], 5)
        self.assertEqual(
            due[0]['points'],
            [[100000, 0, 0, 1], [100400, 10, 0, 0], [100800, 10, 5, 0]],
        )

        # Simulate a point added concurrently while HTTP request is in flight
        lp.add_points([('b1', 100.9, 12, 5, 0)])
        lp.update('b1', 100.9, 12, 5, 'Bot 2')
        lp.mark_sent(due, 101.0)

        due2 = lp.due(101.5)
        self.assertEqual(len(due2), 1)
        self.assertEqual(due2[0]['points'], [[100900, 12, 5, 0]])
        lp.mark_sent(due2, 101.5)

        # No movement and < LIVE_KEEPALIVE -> nothing due
        self.assertEqual(lp.due(105.0), [])
        # After LIVE_KEEPALIVE -> keepalive sent
        keep = lp.due(101.5 + site_sync.LIVE_KEEPALIVE + 0.1)
        self.assertEqual(len(keep), 1)

    def test_due_forwards_telemetry_with_urgent_and_delta_throttling(self):
        lp = site_sync.LivePusher({'url': 'http://localhost', 'token': 'erzm_test'})
        st0 = {'cargoKg': 100.0, 'cargo': [{'code': 'Alumite', 'amount': 100.0}],
               'energy': 5000.0, 'hull': 319.0, 'baseId': None, 'baseName': None,
               'hasProgram': True, 'queueLen': 3}
        lp.update('b1', 100.0, 10, 10, 'Bot 2', status=st0)
        due = lp.due(100.0)
        self.assertEqual(len(due), 1)
        self.assertEqual(due[0]['cargoKg'], 100.0)
        self.assertEqual(due[0]['cargo'], [{'code': 'Alumite', 'amount': 100.0}])
        self.assertEqual(due[0]['queueLen'], 3)
        lp.mark_sent(due, 100.0)

        # Tiny cargo change (< 5 kg) before keepalive -> throttled
        lp.update('b1', 101.0, 10, 10, 'Bot 2', status={**st0, 'cargoKg': 102.0})
        self.assertEqual(lp.due(102.0), [])

        # >= 5 kg cargo change after LIVE_TELEMETRY_INTERVAL -> sent
        lp.update('b1', 106.0, 10, 10, 'Bot 2', status={**st0, 'cargoKg': 108.0})
        due_delta = lp.due(106.0)
        self.assertEqual(len(due_delta), 1)
        self.assertEqual(due_delta[0]['cargoKg'], 108.0)
        lp.mark_sent(due_delta, 106.0)

        # Urgent transition (docking or energy 0) -> sent immediately even < LIVE_TELEMETRY_INTERVAL
        lp.update('b1', 107.0, 10, 10, 'Bot 2', status={**st0, 'energy': 0.0, 'queueLen': 0, 'hasProgram': False})
        due_urgent = lp.due(107.0)
        self.assertEqual(len(due_urgent), 1)
        self.assertEqual(due_urgent[0]['energy'], 0.0)
        self.assertEqual(due_urgent[0]['hasProgram'], False)


if __name__ == '__main__':
    unittest.main()

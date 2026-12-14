"""Botlar yo'li: kuzatuvlardan (qadamlar va joy xabarlari) ixcham va aniq chiziq.

Manbalar: bot ro'yxati patch'idagi joy (har bir o'z boti uchun ~1 soniyada, bot qayerda bo'lmasin) va
qadamlar (bot kamera ko'rgan chunk'da yurganda, har hujayra). Hammasi bitta kuzatuvlar oqimi bo'ladi.

Siqish: faqat bir to'g'ri chiziqda (kollinear) ketgan oraliq nuqtalar tashlanadi (`TOLERANCE = 0.0`) —
har bir 90° burilish, 1 hujayrali siljish va ortga qaytish nuqtasi saqlanadi. Vaqt aniqligi uchun
kesma `MAX_SPAN_SEC` dan uzun bo'lmaydi. Bot turib qolsa — kelgan va ketgan vaqti ikkita nuqta bo'ladi.

Yangi bo'lak (`seg = 1`, xaritada oldingisi bilan tutashtirilmaydi): bot shu vaqtda yetib bora
olmaydigan joyda paydo bo'lsa (sakrash), uzoq tanaffusdan keyin boshqa joyda ko'rinsa yoki vaqt orqaga
ketsa (boshqa yozuv).
"""
from __future__ import annotations

from collections import deque
import math

GAP_SEC = 60.0
MAX_SPAN_SEC = 30.0
TOLERANCE = 0.0
# bot tezligi ~8–17 hujayra/s (tez reaktivlar ~25–30); tarmoq kechikishi bilan birga sakrash chegarasi
MAX_SPEED = 35.0
_JUMP_SLACK = 30
# shuncha turib qolsa — kelgan va ketgan vaqti saqlanadi
_PAUSE_SEC = 5.0
# turgan bot uchun "hali shu yerda" nuqtasi (sayt oxirgi ko'rilgan vaqtni bilsin)
STILL_REFRESH_SEC = 300.0
# vaqt shuncha orqaga ketsa — bu boshqa (oldingi) yozuv
_BACK_SEC = 5.0
_EPS = 0.001
# jonli qadamlar kelib turganda ~1 Hz patch'ning kechikkan eski koordinatasi chiziqni orqaga tortmasin
_MOVE_RECENT_SEC = 2.0
_MOVE_RECENT_MAX = 32

Point = tuple[str, float, int, int, int]   # (bot_id, unix, x, y, seg)


def _on_ray(ax: int, ay: int, px: int, py: int, bx: int, by: int) -> bool:
    """P nuqta A dan B tomonga chizilgan nur ustidami (A -> P -> B bir yo'nalishda)."""
    dx1, dy1 = px - ax, py - ay
    dx2, dy2 = bx - px, by - py
    return dx1 * dy2 == dy1 * dx2 and dx1 * dx2 + dy1 * dy2 > 0


def order_moves(
    moves: list[tuple[int, int, int, int]],
    cur: tuple[int, int] | None = None,
) -> list[tuple[int, int, int, int]]:
    """Bitta freymdagi bot qadamlarini uzluksiz zanjir tartibiga keltiradi (chunk chegarasida tartib buzilsa)."""
    if len(moves) <= 1:
        return list(moves)
    by_start: dict[tuple[int, int], deque[int]] = {}
    for idx, (x0, y0, _, _) in enumerate(moves):
        by_start.setdefault((x0, y0), deque()).append(idx)
    used = [False] * len(moves)
    out: list[tuple[int, int, int, int]] = []

    def follow(pos: tuple[int, int]) -> None:
        while True:
            q = by_start.get(pos)
            idx = None
            while q:
                cand = q.popleft()
                if not used[cand]:
                    idx = cand
                    break
            if idx is None:
                return
            used[idx] = True
            m = moves[idx]
            out.append(m)
            pos = (m[2], m[3])

    if cur is not None:
        follow(cur)

    while len(out) < len(moves):
        remaining_ends = {(moves[i][2], moves[i][3]) for i in range(len(moves)) if not used[i]}
        start_idx = next(
            (i for i in range(len(moves)) if not used[i] and (moves[i][0], moves[i][1]) not in remaining_ends),
            None,
        )
        if start_idx is None:
            start_idx = next(i for i in range(len(moves)) if not used[i])
        used[start_idx] = True
        m = moves[start_idx]
        out.append(m)
        follow((m[2], m[3]))

    return out


class TrackBuilder:
    def __init__(self):
        self._st: dict[str, dict] = {}

    # holat: anchor — oxirgi saqlangan (t, x, y); pending — undan keyingi hali saqlanmagan oxirgi nuqta;
    # cur — hozirgi joy, arrived — unga kelgan vaqt, seen — u yerda oxirgi marta ko'rilgan vaqt.

    @staticmethod
    def _emit(bot: str, st: dict, t: float, x: int, y: int, seg: int = 0) -> Point:
        t_ms = math.floor(t * 1000.0 + 0.5)
        if st['emitted_ms'] is not None:
            t_ms = max(t_ms, st['emitted_ms'] + 1)   # ms darajasida ham qat'iy o'sib boradi
        st['emitted_ms'] = t_ms
        t_q = t_ms / 1000.0
        st['anchor'] = (t_q, x, y)
        return bot, t_q, x, y, seg

    def _start(self, bot: str, ts: float, x: int, y: int, after_ms: int | None = None) -> list[Point]:
        st = {
            'anchor': None,
            'pending': None,
            'cur': (x, y),
            'arrived': ts,
            'seen': ts,
            'emitted_ms': after_ms,
            'last_move_ts': -math.inf,
            'recent_moves': deque(maxlen=_MOVE_RECENT_MAX),
        }
        self._st[bot] = st
        return [self._emit(bot, st, ts, x, y, 1)]

    def _close(self, bot: str, st: dict, still_after: float) -> list[Point]:
        """Saqlanmagan oxirgi joy; bot u yerda `still_after` dan uzoq tursa — oxirgi ko'rilgan vaqti ham."""
        out: list[Point] = []
        if st['pending'] is not None:
            t, x, y = st['pending']
            out.append(self._emit(bot, st, t, x, y))
            st['pending'] = None
        if st['seen'] - st['anchor'][0] >= still_after:
            out.append(self._emit(bot, st, st['seen'], *st['cur']))
        return out

    def observe(self, bot: str, ts: float, x: int, y: int, *, from_move: bool = False) -> list[Point]:
        """Bot shu vaqtda shu hujayrada. Qaytaradi: saqlanadigan nuqtalar."""
        st = self._st.get(bot)
        out: list[Point] = []
        if st is not None and ts < st['seen'] - _BACK_SEC:
            out += self._close(bot, st, _PAUSE_SEC)
            st = None
        if st is None:
            return out + self._start(bot, ts, x, y)
        if (not from_move and ts - st['last_move_ts'] < _MOVE_RECENT_SEC
                and (x, y) != st['cur']
                and any((mx, my) == (x, y) and ts - mt < _MOVE_RECENT_SEC
                        for mt, mx, my in st['recent_moves'])):
            return out
        ts = max(ts, st['seen'])
        if (x, y) == st['cur']:
            st['seen'] = ts
            return out
        cx, cy = st['cur']
        dt = ts - st['seen']
        if dt > GAP_SEC or max(abs(x - cx), abs(y - cy)) > MAX_SPEED * dt + _JUMP_SLACK:
            out += self._close(bot, st, _PAUSE_SEC)
            return out + self._start(bot, ts, x, y, after_ms=st['emitted_ms'])
        if st['seen'] - st['arrived'] >= _PAUSE_SEC:
            out += self._close(bot, st, _PAUSE_SEC)      # turgan joyi: kelgan va ketgan vaqti
        ts = max(ts, st['seen'] + _EPS)
        if st['pending'] is None:
            st['pending'] = (ts, x, y)
        else:
            t0, ax, ay = st['anchor']
            t1, px, py = st['pending']
            if ts - t0 <= MAX_SPAN_SEC and _on_ray(ax, ay, px, py, x, y):
                st['pending'] = (ts, x, y)
            else:
                out.append(self._emit(bot, st, t1, px, py))
                st['pending'] = (ts, x, y)
        st.update(cur=(x, y), arrived=ts, seen=ts)
        return out

    def add(self, bot: str, ts: float, x0: int, y0: int, x1: int, y1: int) -> list[Point]:
        """Bitta qadam (x0, y0) -> (x1, y1)."""
        st = self._st.get(bot)
        out: list[Point] = []
        if st is None or st['cur'] not in ((x0, y0), (x1, y1)):
            out += self.observe(bot, ts - _EPS, x0, y0, from_move=True)
        out += self.observe(bot, ts, x1, y1, from_move=True)
        st = self._st[bot]
        t_seen = st['seen']
        st['last_move_ts'] = t_seen
        st['recent_moves'].append((t_seen, x0, y0))
        st['recent_moves'].append((t_seen, x1, y1))
        return out

    def current(self, bot: str) -> tuple[float, int, int] | None:
        """Botning oxirgi ma'lum (vaqt, x, y) holati."""
        st = self._st.get(bot)
        if st is None:
            return None
        return st['seen'], st['cur'][0], st['cur'][1]

    def flush(self, final: bool = False) -> list[Point]:
        """Botlarning hali saqlanmagan joyi — yuborishdan oldin, bot qayerdaligi saytda ko'rinsin.

        Turgan bot uchun "hali shu yerda" nuqtasi `STILL_REFRESH_SEC` da bir marta (`final` da — doim).
        """
        out: list[Point] = []
        for bot, st in self._st.items():
            out += self._close(bot, st, _PAUSE_SEC if final else STILL_REFRESH_SEC)
        return out

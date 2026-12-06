"""Botlar yo'li: kuzatuvlardan (qadamlar va joy xabarlari) ixcham chiziq.

Manbalar: bot ro'yxati patch'idagi joy (har bir o'z boti uchun ~1 soniyada, bot qayerda bo'lmasin) va
qadamlar (bot kamera ko'rgan chunk'da yurganda, har hujayra). Hammasi bitta kuzatuvlar oqimi bo'ladi.

Siqish: oxirgi saqlangan nuqtadan hozirgi joyga to'g'ri chiziq o'tkaziladi; oradagi kuzatuvlar undan
`TOLERANCE` hujayradan uzoqlashmasa — saqlanmaydi (to'g'ri va diagonal "zinapoya" yo'l bitta kesma
bo'ladi). Vaqt aniqligi uchun kesma `MAX_SPAN_SEC` dan uzun bo'lmaydi. Bot turib qolsa — kelgan va
ketgan vaqti ikkita nuqta bo'ladi.

Yangi bo'lak (`seg = 1`, xaritada oldingisi bilan tutashtirilmaydi): bot shu vaqtda yetib bora
olmaydigan joyda paydo bo'lsa (sakrash), uzoq tanaffusdan keyin boshqa joyda ko'rinsa yoki vaqt orqaga
ketsa (boshqa yozuv).
"""
from __future__ import annotations

import math

GAP_SEC = 60.0
MAX_SPAN_SEC = 30.0
TOLERANCE = 1.0
# bot tezligi ~8–17 hujayra/s; undan tezroq "yurish" — sakrash
MAX_SPEED = 20.0
_JUMP_SLACK = 2
# shuncha turib qolsa — kelgan va ketgan vaqti saqlanadi
_PAUSE_SEC = 5.0
# turgan bot uchun "hali shu yerda" nuqtasi (sayt oxirgi ko'rilgan vaqtni bilsin)
STILL_REFRESH_SEC = 300.0
# vaqt shuncha orqaga ketsa — bu boshqa (oldingi) yozuv
_BACK_SEC = 5.0
_MAX_BUF = 4000
_EPS = 0.001

Point = tuple[str, float, int, int, int]   # (bot_id, unix, x, y, seg)


def _off_line(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    """Nuqtadan AB kesmagacha masofa."""
    dx, dy = bx - ax, by - ay
    n = dx * dx + dy * dy
    k = 0.0 if n == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / n))
    return math.hypot(px - (ax + k * dx), py - (ay + k * dy))


class TrackBuilder:
    def __init__(self):
        self._st: dict[str, dict] = {}

    # holat: anchor — oxirgi saqlangan (t, x, y); buf — undan keyingi saqlanmagan kuzatuvlar;
    # cur — hozirgi joy, arrived — unga kelgan vaqt, seen — u yerda oxirgi marta ko'rilgan vaqt.

    @staticmethod
    def _emit(bot: str, st: dict, t: float, x: int, y: int, seg: int = 0) -> Point:
        if st['emitted_t'] is not None:
            t = max(t, st['emitted_t'] + _EPS)   # bitta bot nuqtalari vaqti qat'iy o'sib boradi
        st['emitted_t'] = t
        st['anchor'] = (t, x, y)
        return bot, t, x, y, seg

    def _start(self, bot: str, ts: float, x: int, y: int, after: float | None = None) -> list[Point]:
        st = {'anchor': None, 'buf': [], 'cur': (x, y), 'arrived': ts, 'seen': ts, 'emitted_t': after}
        self._st[bot] = st
        return [self._emit(bot, st, ts, x, y, 1)]

    def _close(self, bot: str, st: dict, still_after: float) -> list[Point]:
        """Saqlanmagan oxirgi joy; bot u yerda `still_after` dan uzoq tursa — oxirgi ko'rilgan vaqti ham."""
        out: list[Point] = []
        if st['buf']:
            t, x, y = st['buf'][-1]
            out.append(self._emit(bot, st, t, x, y))
            st['buf'] = []
        if st['seen'] - st['anchor'][0] >= still_after:
            out.append(self._emit(bot, st, st['seen'], *st['cur']))
        return out

    def observe(self, bot: str, ts: float, x: int, y: int) -> list[Point]:
        """Bot shu vaqtda shu hujayrada. Qaytaradi: saqlanadigan nuqtalar."""
        st = self._st.get(bot)
        out: list[Point] = []
        if st is not None and ts < st['seen'] - _BACK_SEC:
            out += self._close(bot, st, _PAUSE_SEC)
            st = None
        if st is None:
            return out + self._start(bot, ts, x, y)
        ts = max(ts, st['seen'])
        if (x, y) == st['cur']:
            st['seen'] = ts
            return out
        cx, cy = st['cur']
        dt = ts - st['seen']
        if dt > GAP_SEC or max(abs(x - cx), abs(y - cy)) > MAX_SPEED * dt + _JUMP_SLACK:
            out += self._close(bot, st, _PAUSE_SEC)
            return out + self._start(bot, ts, x, y, after=st['emitted_t'])
        if st['seen'] - st['arrived'] >= _PAUSE_SEC:
            out += self._close(bot, st, _PAUSE_SEC)      # turgan joyi: kelgan va ketgan vaqti
        ts = max(ts, st['seen'] + _EPS)
        st['buf'].append((ts, x, y))
        st.update(cur=(x, y), arrived=ts, seen=ts)
        buf = st['buf']
        if len(buf) >= 2:
            t0, ax, ay = st['anchor']
            if (ts - t0 > MAX_SPAN_SEC or len(buf) > _MAX_BUF
                    or any(_off_line(px, py, ax, ay, x, y) > TOLERANCE for _, px, py in buf[:-1])):
                t1, x1, y1 = buf[-2]
                out.append(self._emit(bot, st, t1, x1, y1))
                st['buf'] = [buf[-1]]
        return out

    def add(self, bot: str, ts: float, x0: int, y0: int, x1: int, y1: int) -> list[Point]:
        """Bitta qadam (x0, y0) -> (x1, y1)."""
        st = self._st.get(bot)
        out: list[Point] = []
        if st is None or st['cur'] not in ((x0, y0), (x1, y1)):
            out += self.observe(bot, ts - _EPS, x0, y0)
        return out + self.observe(bot, ts, x1, y1)

    def flush(self, final: bool = False) -> list[Point]:
        """Botlarning hali saqlanmagan joyi — yuborishdan oldin, bot qayerdaligi saytda ko'rinsin.

        Turgan bot uchun "hali shu yerda" nuqtasi `STILL_REFRESH_SEC` da bir marta (`final` da — doim).
        """
        out: list[Point] = []
        for bot, st in self._st.items():
            out += self._close(bot, st, _PAUSE_SEC if final else STILL_REFRESH_SEC)
        return out

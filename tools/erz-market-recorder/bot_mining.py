"""Botlar hozir nimani qazayotgani — SCBotExtractionInfo (55) xabarlaridan.

O'yin har qazish qadamida (~0,4 s) seans boshidan beri jami olinganini (`gathered`) va seans
davomiyligini (`elapsed`, server soniyasi) yuboradi. Shundan:

* seansdagi har mineral jami (o'yindagi «Добыча» paneli bilan bir xil);
* hozirgi tezlik — so'nggi `WINDOW` soniyadagi o'sish (kg/soat). Seans boshida bot boshqa
  qatlamni qazigan bo'lsa, o'sha minerallar tezligi 0 bo'ladi: aynan hozir qazilayotgani ajraladi;
* qazish to'xtagani — `STALE` soniya xabar kelmasa.

Vaqt server soniyalari (`elapsed`) bo'yicha hisoblanadi — tarmoq kechikishi tezlikni buzmaydi.
"""
from __future__ import annotations

from collections import deque

WINDOW = 60.0        # hozirgi tezlik shuncha soniyadagi o'sishdan
MIN_SPAN = 8.0       # oyna bundan qisqa bo'lsa — seans o'rtachasi
SAMPLE_STEP = 1.0    # tarixga soniyasiga ko'pi bilan bitta nuqta
STALE = 12.0         # shuncha soniya xabar kelmasa — qazish to'xtagan
MAX_ITEMS = 32
_RESET_SLACK = 1.0   # elapsed shuncha soniyadan ko'p kamaysa — yangi seans


class _Session:
    __slots__ = ('ts', 'elapsed', 'gathered', 'missed', 'history')

    def __init__(self):
        self.ts = 0.0
        self.elapsed = 0.0
        self.gathered: dict[str, float] = {}
        self.missed: dict[str, float] = {}
        self.history: deque[tuple[float, dict[str, float]]] = deque()


class ExtractionTracker:
    """Har bot uchun joriy qazish seansi (faqat xotirada)."""

    def __init__(self):
        self._bots: dict[str, _Session] = {}

    def add(self, ext: dict, ts: float) -> None:
        """`erz_protocol.parse_bot_extraction` natijasi; `ts` — freym kelgan payt (unix s)."""
        bot_id = ext['bot_id']
        elapsed = float(ext['elapsed'])
        s = self._bots.get(bot_id)
        if s is None or elapsed + _RESET_SLACK < s.elapsed:
            s = _Session()
            self._bots[bot_id] = s
        elif ts < s.ts:
            return
        s.ts = ts
        s.elapsed = elapsed
        s.gathered = {c: v for c, v in ext['gathered'].items() if v > 0}
        s.missed = {c: v for c, v in ext['missed'].items() if v > 0}
        if not s.history or elapsed - s.history[-1][0] >= SAMPLE_STEP:
            s.history.append((elapsed, dict(s.gathered)))
        # oynadan eski nuqtalar kerak emas, lekin oyna boshini belgilovchi bittasi qoladi
        while len(s.history) >= 2 and s.history[1][0] <= elapsed - WINDOW:
            s.history.popleft()

    def active(self, bot_id: str, now: float) -> bool:
        s = self._bots.get(bot_id)
        return s is not None and now - s.ts <= STALE

    def snapshot(self, bot_id: str, now: float) -> dict | None:
        """Saytga yuboriladigan holat yoki None (qazimayapti / xabar eskirgan).

        `{'at': unix ms, 'elapsed': s, 'items': [{'code', 'amount', 'rate', 'missed'?}]}` —
        `amount` seans jami (kg yoki dona), `rate` hozirgi tezlik (soatiga), avval hozir
        qazilayotganlar (tezlik bo'yicha), keyin seansda oldinroq olinganlar.
        """
        s = self._bots.get(bot_id)
        if s is None or now - s.ts > STALE or not s.gathered:
            return None
        base_elapsed, base = self._window_base(s)
        span = s.elapsed - base_elapsed
        items = []
        for code, amount in s.gathered.items():
            if span >= MIN_SPAN:
                rate = max(0.0, amount - base.get(code, 0.0)) / span * 3600.0
            elif s.elapsed > 0:
                rate = amount / s.elapsed * 3600.0
            else:
                rate = 0.0
            item = {'code': code, 'amount': round(amount, 2), 'rate': round(rate, 1)}
            missed = s.missed.get(code)
            if missed:
                item['missed'] = round(missed, 2)
            items.append(item)
        # faqat olinmay qolgan (gathered'da yo'q) minerallar ham ko'rinsin
        for code, missed in s.missed.items():
            if code not in s.gathered:
                items.append({'code': code, 'amount': 0.0, 'rate': 0.0, 'missed': round(missed, 2)})
        items.sort(key=lambda i: (-i['rate'], -i['amount'], i['code']))
        return {'at': int(round(s.ts * 1000)), 'elapsed': round(s.elapsed, 1), 'items': items[:MAX_ITEMS]}

    @staticmethod
    def _window_base(s: _Session) -> tuple[float, dict[str, float]]:
        """Tezlik hisoblanadigan boshlang'ich nuqta.

        Seans oynadan qisqa bo'lsa — seans boshi (0, {}): hamma olingani oyna ichida. Aks holda
        tarixning birinchi nuqtasi — `add` uni oyna boshidan oldingi oxirgi nuqtagacha qirqadi
        (recorder seans o'rtasida ishga tushgan bo'lsa — birinchi kuzatilgan nuqta).
        """
        if s.elapsed <= WINDOW or not s.history:
            return 0.0, {}
        return s.history[0]


def active_codes(snapshot: dict | None) -> frozenset[str]:
    """Hozir qazilayotgan (tezligi > 0) minerallar."""
    if not snapshot:
        return frozenset()
    return frozenset(i['code'] for i in snapshot.get('items') or () if i.get('rate', 0) > 0)

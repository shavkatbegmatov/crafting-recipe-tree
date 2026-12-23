"""Qazish ko'paytmalari: o'yindagi hujayra oynasida «ИТОГО» shulardan hisoblanadi.

O'yin bir jinsdan chiqadigan mineralni shunday hisoblaydi (hujayra ustidagi oyna, qatorlar tartibida):

    базовый дроп (kg, ehtimol)            `lootByShape` — saytda jadval sifatida bor
    × экстракторы                          bot, mineral bo'yicha (`extractionByItem`)
    × эффект бура — faqat EHTIMOLGA        bot (`drillMult`), 100% dan oshmaydi
    × корпус                               bot (`bodyExtractionMult`)
    × бонус региона                        sputnikdagi koeffitsient — saytda bor
    × ko'nikmalar                          o'yinchi: «Добыча» hammaga, qolganlari mineral sinfiga qarab

Ko'nikma ko'paytmasi serverdan tayyor kelmaydi: o'yin uni daraja va qoidalardagi formuladan (`effectLaw`)
o'zi hisoblaydi — `effect_value`. Tekshirilgan: 135-daraja «Добыча» — 2048 (o'yinda ×2.05), 46-daraja
«Грануляция» — 3088 (×3.09).

Qoidalar va hamma narsa kirish freymida (SCInitGameplay, 8) keladi. Daraja o'zgarsa SCUserInfo (13),
bot jihozi almashsa SCPlayStatus (51) — bularda formulalar yo'q, oxirgi ma'lumlari ishlatiladi.
"""
from __future__ import annotations

import math
import struct

from erz_protocol import (BOT_NAME_FRAME_TYPES, ITEM_ID, ITEMS, TYPE_INIT_GAMEPLAY, TYPE_USER_INFO,
                          ParseError, _is_uuid4, _Reader, find_bot_names, has_message_type)

# Ability enum'idagi qazishga tegishli ko'nikmalar (o'yin tartibida)
SKILLS = {
    0: 'Mining', 1: 'Crushing', 2: 'Excavation', 3: 'Selectivity', 7: 'Extraction', 8: 'Washing',
    9: 'Demagnetization', 10: 'Filtration', 11: 'Carbosorption', 12: 'Trapping', 13: 'Granulation',
    14: 'Leaching',
}
STATS_FRAME_TYPES = frozenset(BOT_NAME_FRAME_TYPES | {TYPE_INIT_GAMEPLAY, TYPE_USER_INFO})

_LAW_FIELDS = ('delta', 'b', 'start', 'lambda', 'C', 'ldelta', 'sdelta', 'cdelta', 'qdelta', 'qidelta',
               'dxdelta', 'limit', 'limit2', 'limit3', 'min', 'max', 'mult', 'roundTo')
_LAW_TYPES = ('linear', 'linear1', 'square', 'cubic', 'exp')
_MAX_ABILITY = 96
_MIN_ABILITIES = 15          # qazish ko'nikmalari 0..14 — jadval bundan qisqa bo'lmaydi
_MAX_LEVEL = 100_000
_MAX_SLOTS = 64
_MAX_MULT = 1000.0
# Bur turlari (o'yinda «бур», «отбойник», «фреза», «лазерный бур») — oynadagi «эффект …» shundan
_DRILLS = frozenset(ITEM_ID[c] for c in ('Drill', 'Impactor', 'Cutter', 'LaserDrill'))


def _bit(r: _Reader) -> bool:
    v = r.u8()
    if v > 1:
        raise ParseError('bayroq 0/1 emas')
    return v == 1


def _i32(r: _Reader) -> int:
    r.need(4)
    v = struct.unpack_from('<i', r.b, r.p)[0]
    r.p += 4
    return v


# --- formulalar (Law) --------------------------------------------------------

def _law(r: _Reader) -> dict:
    """`u8 tur | f64 a | 18 × (u8 bor/yo'q + f64) | u8 progressive | u8 smart`."""
    kind = r.u8()
    if kind >= len(_LAW_TYPES):
        raise ParseError('formula turi noma\'lum')
    law: dict = {'type': _LAW_TYPES[kind], 'a': r.f64()}
    for name in _LAW_FIELDS:
        if _bit(r):
            law[name] = r.f64()
    law['progressive'] = _bit(r)
    law['smart'] = _bit(r)
    return law


def _base_value(law: dict, n: float) -> float:
    a, delta, kind = law['a'], law.get('delta', 0.0), law['type']
    if kind == 'exp':
        b = law.get('b', 0.0)
        power = (n - law.get('start', 0.0)) ** law.get('delta', 1.0) / law['lambda']
        v = b + (a - b) * 0.5 ** power
    else:
        v = a + delta * {'linear': n, 'linear1': n - 1, 'square': n * n, 'cubic': n ** 3}[kind]
    v += law.get('C', 0.0)
    for name, p in (('ldelta', 1), ('sdelta', 2), ('cdelta', 3), ('qdelta', 4), ('qidelta', 5), ('dxdelta', 10)):
        v += law.get(name, 0.0) * n ** p
    # Yumshoq chegaralar: birinchisi natural, qolgan ikkitasi o'nlik logarifm bilan
    for name, log in (('limit', math.log), ('limit2', math.log10), ('limit3', math.log10)):
        cap = law.get(name)
        if cap is not None and v > cap:
            v = cap + cap * log(v / cap)
    if 'max' in law:
        v = min(v, law['max'])
    if 'min' in law:
        v = max(v, law['min'])
    return v * law.get('mult', 1.0)


def effect_value(law: dict, level: int) -> float:
    """O'yindagi `Model.law`: formulaning `level` darajadagi qiymati (1000 — ko'paytma ×1)."""
    v = _base_value(law, level)
    if law['smart']:
        step = abs(_base_value(law, level + 1) - v)
        to = 100.0 if step > 200 else 25.0 if step > 100 else 10.0 if step > 20 else 0.0
        return math.floor(v / to + 0.5) * to if to else v
    if law['progressive']:
        raise ParseError('pog\'onali yaxlitlash qo\'llanmaydi')   # qazish ko'nikmalarida uchramagan
    to = law.get('roundTo', 0.0)
    return round(v / to) * to if to > 0 else v


def _abilities(r: _Reader) -> dict[int, dict]:
    n = r.u8()
    if not _MIN_ABILITIES <= n <= _MAX_ABILITY:
        raise ParseError('ko\'nikmalar soni g\'alati')
    out: dict[int, dict] = {}
    for i in range(n):
        key = r.u8()
        if key > _MAX_ABILITY or key in out or (i == 0 and key != 0):
            raise ParseError('ko\'nikma kodi g\'alati')
        if r.u8() > 15 or r.u8() > 15:        # category, color
            raise ParseError('ko\'nikma turi g\'alati')
        for _ in range(2):                    # targetClass, reqAbility
            if _bit(r) and r.u8() > _MAX_ABILITY:
                raise ParseError('ko\'nikma bog\'lanishi g\'alati')
        if not 0 <= _i32(r) <= _MAX_LEVEL or _i32(r) < 0:     # reqLevel, reqRpp
            raise ParseError('ko\'nikma sharti g\'alati')
        r.need(8)
        r.p += 8                              # treePos (2 × f32)
        _law(r)                               # expLaw
        _law(r)                               # priceLaw
        out[key] = _law(r)                    # effectLaw
    return out


def find_skill_laws(frame: bytes) -> dict[int, dict]:
    """Kirish freymidagi ko'nikmalar jadvali: kod -> `effectLaw`. Topilmasa — bo'sh."""
    if not frame or frame[0] != TYPE_INIT_GAMEPLAY:
        return {}
    end = len(frame) - 2
    i = frame.find(b'\0', 1)
    while 0 < i <= end:
        # `u8 soni | u8 0 (Mining) | u8 category | u8 color`
        if _MIN_ABILITIES <= frame[i - 1] <= _MAX_ABILITY and frame[i + 1] <= 15:
            try:
                laws = _abilities(_Reader(frame, i - 1))
                if all(k in laws for k in SKILLS):
                    return laws
            except (ParseError, KeyError, ValueError, ZeroDivisionError, OverflowError):
                pass
        i = frame.find(b'\0', i + 1)
    return {}


# --- darajalar ----------------------------------------------------------------

def _skill_levels(r: _Reader) -> tuple[dict[int, int], set[int]]:
    """UserInfo'dagi `abilitySlots | abilityStates`: (kod -> daraja, o'rnatilganlari)."""
    n = r.u8()
    if not 1 <= n <= _MAX_SLOTS:
        raise ParseError('uyalar soni g\'alati')
    installed: list[int] = []
    for _ in range(n):
        if _bit(r):
            installed.append(r.u8())
    if not installed or max(installed) > _MAX_ABILITY or len(set(installed)) != len(installed):
        raise ParseError('uyalar g\'alati')
    m = r.u8()
    if not len(installed) <= m <= _MAX_ABILITY:
        raise ParseError('darajalar soni g\'alati')
    levels: dict[int, int] = {}
    for _ in range(m):
        key, level, exp, refunded = r.u8(), _i32(r), r.f64(), _i32(r)
        if key > _MAX_ABILITY or key in levels or not 0 <= level <= _MAX_LEVEL or exp < 0 or refunded < 0:
            raise ParseError('daraja yozuvi g\'alati')
        levels[key] = level
    if not set(installed) <= levels.keys():
        raise ParseError('o\'rnatilgan ko\'nikmaning darajasi yo\'q')
    return levels, set(installed)


def find_skill_levels(frame: bytes, min_learned: int = 1) -> tuple[int, dict[int, int]] | None:
    """(o'rganilgan ko'nikmalar soni, o'rnatilgan — ta'sir qiladigan — ko'nikmalar darajasi) yoki None.

    `min_learned` — bundan qisqa ro'yxat tasodifiy moslik: o'rganilganlari soni kamaymaydi.
    """
    if not frame or not has_message_type(frame, {TYPE_INIT_GAMEPLAY, TYPE_USER_INFO}):
        return None
    best: tuple[int, dict[int, int]] | None = None
    for i in range(1, len(frame) - 20):
        if not 1 <= frame[i] <= _MAX_SLOTS or frame[i + 1] > 1:
            continue
        try:
            levels, installed = _skill_levels(_Reader(frame, i))
        except ParseError:
            continue
        # Uyalar ro'yxati boshida bo'sh uya bo'lsa, ichkaridan ham "to'g'ri" o'qilishi mumkin — eng uzuni haqiqiy
        if len(levels) >= min_learned and (best is None or len(levels) > best[0]):
            best = len(levels), {k: v for k, v in levels.items() if k in installed}
    return best


def skill_mults(laws: dict[int, dict], levels: dict[int, int]) -> dict[str, dict]:
    """Qazish ko'nikmalari: nom -> {level, mult}. O'rnatilmagani ro'yxatda yo'q (ta'siri ×1)."""
    out: dict[str, dict] = {}
    for key, name in SKILLS.items():
        level = levels.get(key, 0)
        if level <= 0 or key not in laws:
            continue
        mult = effect_value(laws[key], level) / 1000.0
        if not 0 < mult <= _MAX_MULT:
            raise ParseError('ko\'nikma ta\'siri g\'alati')
        out[name] = {'level': level, 'mult': round(mult, 4)}
    return out


# --- botlar -------------------------------------------------------------------

def _slots(frame: bytes, start: int, end: int) -> list[int | None] | None:
    """Bot jihozi: `u8 soni | soni × (u8 yoqilgan | u8 bor | [u8 item])` — [start, end) ichidan."""
    for i in range(start, end):
        if not 8 <= frame[i] <= _MAX_SLOTS:
            continue
        r = _Reader(frame, i)
        n = r.u8()
        items: list[int | None] = []
        try:
            for _ in range(n):
                _bit(r)
                items.append(r.u8() if _bit(r) else None)
        except ParseError:
            continue
        used = [x for x in items if x is not None]
        if used and r.p <= end and all(ITEM_ID['Block'] <= x < len(ITEMS) for x in used):
            return items
    return None


def _item_mults(r: _Reader) -> tuple[dict[str, float], float, float]:
    """BotAttributes oxiri: `u8 soni | (u8 item | f64)… | f64 drillMult | f64 bodyExtractionMult`."""
    n = r.u8()
    items: dict[str, float] = {}
    for i in range(n):
        if r.u8() != i:
            raise ParseError('itemlar ketma-ketligi buzilgan')
        v = r.f64()
        if not 0 <= v <= _MAX_MULT:
            raise ParseError('item ko\'paytmasi g\'alati')
        if v != 1.0:
            items[ITEMS[i]] = round(v, 4)
    drill, body = r.f64(), r.f64()
    if not 0 < drill <= _MAX_MULT or not 0 < body <= _MAX_MULT:
        raise ParseError('bot ko\'paytmasi g\'alati')
    return items, drill, body


def find_bot_mults(frame: bytes, own_bots) -> dict[str, dict]:
    """O'z botlari ko'paytmalari: id -> {drill, body, items, drillCode, bodyCode}.

    Har bot yozuvi `uuid | nom | … | jihoz | … | xossalar`; xossalar oxiridagi item jadvali
    (kodlar 0 dan ketma-ket, hamma item) — ishonchli belgi, egasi — undan oldingi eng yaqin bot nomi.
    """
    if not frame or not has_message_type(frame, STATS_FRAME_TYPES):
        return {}
    starts: list[tuple[int, str]] = []
    for bot_id, name in find_bot_names(frame, own_bots).items():
        key = _uuid_bytes(bot_id) + bytes([len(name.encode('utf-8'))]) + name.encode('utf-8')
        i = frame.find(key)
        while i >= 0:
            starts.append((i + len(key), bot_id))
            i = frame.find(key, i + 1)
    starts.sort()
    out: dict[str, dict] = {}
    marker = bytes([len(ITEMS), 0])
    prev_end = 0
    i = frame.find(marker)
    while i >= 0:
        r = _Reader(frame, i)
        try:
            items, drill, body = _item_mults(r)
        except ParseError:
            i = frame.find(marker, i + 1)
            continue
        owner = next(((p, b) for p, b in reversed(starts) if prev_end <= p < i), None)
        if owner and owner[1] not in out:
            slots = _slots(frame, owner[0], i) or []
            drill_id = next((x for x in slots if x in _DRILLS), None)
            out[owner[1]] = {
                'drill': round(drill, 4), 'body': round(body, 4), 'items': items,
                'drillCode': ITEMS[drill_id] if drill_id is not None else None,
                'bodyCode': ITEMS[slots[0]] if slots and slots[0] is not None else None,
            }
        prev_end = r.p
        i = frame.find(marker, r.p)
    return out


def _uuid_bytes(bot_id: str) -> bytes:
    return bytes.fromhex(bot_id.replace('-', ''))


# --- holat --------------------------------------------------------------------

class MiningStats:
    """Oxirgi ma'lum ko'paytmalar. `state` — bazada (meta) saqlanadigan JSON."""

    def __init__(self, state: dict | None = None):
        s = state if isinstance(state, dict) else {}
        self.laws: dict[int, dict] = {int(k): v for k, v in (s.get('laws') or {}).items()}
        self.skills: dict[str, dict] = dict(s.get('skills') or {})
        self.bots: dict[str, dict] = dict(s.get('bots') or {})
        self.learned: int = s.get('learned') or 0
        self.captured: float | None = s.get('captured')

    @property
    def state(self) -> dict:
        return {'laws': self.laws, 'learned': self.learned, 'skills': self.skills, 'bots': self.bots,
                'captured': self.captured}

    def observe(self, frame: bytes, ts: float, own_bots) -> bool:
        """Freymdan yangilaydi. O'zgargan bo'lsa — True. O'qib bo'lmagan qism avvalgisicha qoladi."""
        if not frame or not has_message_type(frame, STATS_FRAME_TYPES):
            return False
        laws = find_skill_laws(frame)
        if laws:
            self.laws = {k: laws[k] for k in SKILLS}
        skills = self.skills
        # kirish freymi to'liq (jadval ham bor) — boshqasida ro'yxat avvalgidan qisqa bo'lolmaydi
        found = find_skill_levels(frame, 1 if laws else max(1, self.learned))
        if found and self.laws:
            try:
                skills = skill_mults(self.laws, found[1])
                self.learned = found[0]
            except (ParseError, KeyError, ValueError, ZeroDivisionError, OverflowError):
                pass
        bots = {**self.bots, **find_bot_mults(frame, own_bots)}
        bots = {b: v for b, v in bots.items() if b in own_bots}
        if skills == self.skills and bots == self.bots:
            return False
        self.skills, self.bots, self.captured = skills, bots, ts
        return True

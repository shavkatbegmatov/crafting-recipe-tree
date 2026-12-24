"""O'yindagi kontraktlar: takliflar, olingan kontrakt, kompaniyalar ta'siri va smena bonusi.

Hammasi bitta xabarda keladi — SCContractsState (28). Tuzilishi o'yin klientidagi `deserialize` dan
(5.23.0) aynan olingan; ro'yxatlar soni LEB128, pul va miqdorlar — f64 (1/100 birlikda):

    u8 28
    ro'yxat takliflar (ContractOffer):
        u8 kompaniya, u8 loyiha, u8 shablon, u8 bosqich turi, i32 bosqich raqami
        ro'yxat retsept: u8 item, f64 miqdor
        f64 mukofot, i32 progressDelta, i32 progress, i32 cap, i32 x, i32 y (topshirish zonasi)
        u8 ombordan topshiriladimi, f64 bajarish muddati (s), i32 objectiveTarget
    ro'yxat olingan kontraktlar (ContractActive):
        u8 kompaniya … i32 bosqich raqami (yuqoridagidek), uuid stageInstanceId
        ro'yxat retsept, ro'yxat topshirilgani
        f64 mukofot, i32 progressDelta, i32 progress, i32 cap, i32 x, i32 y
        f64 olingan vaqt, f64 tugash vaqti (unix), i32 topshirishlar soni, f64 olingan pul
        i32 bonus koeffitsienti, u8 ombordan, u8 bekor qilinsa nima bo'lishi
        i32 objectiveProgress, i32 objectiveTarget
        ro'yxat topshiriqlar: u8 tur, u8 item, f64 pul, u8 bajarildi, u8 texnologiya, i32 soni, i32 progress
        u8 mukofotni olish mumkin
    ro'yxat kompaniyalarga kiritilgan jami: u8 kompaniya, f64 pul
    ro'yxat o'yinchining hissasi: xuddi shunday
    f64 faol qism tugashi, f64 mavsum tugashi (unix)
    u8 smena bonusi tayyormi, f64 qachon tayyor bo'ladi (unix), i32 koeffitsient

Mukofot retsept TO'LIQ topshirilganda beriladi, keyin o'sha kontrakt davom etadi — shuning uchun
topshirishlar soni bor. Bir vaqtda bitta kontrakt olinadi.
"""
from __future__ import annotations

import struct

from erz_protocol import ITEMS, ParseError, _Reader, game_amount
from mining_stats import _bit, _i32

TYPE_CONTRACTS_STATE = 28
_TYPE_FIELD_CHUNKS = 44     # xarita freymi: ichida 28 (углистая порода) minglab — qidirilmaydi

# O'yindagi enum'lar tartibi (5.23.0)
COMPANIES = ('Marex', 'Valtera', 'Clarion')
TEMPLATES = (
    'SurveyMarkout', 'DrillWells', 'SetAnchors', 'PressureGrout', 'InstallPylons', 'ErectDrillMast',
    'InstallSolarFrame', 'InstallBatterySection', 'LinearSurveyMarkout', 'PourFoundation', 'InstallInitialSection',
    'InstallTruss', 'InstallGuideway', 'InstallAccelerator', 'InstallExitCalibration', 'InstallBrakingSection',
    'InstallCableTrunk', 'InstallCentralModule', 'AssembleSupportMasts', 'InstallProtectiveFrame',
    'DeploySensorPosts', 'InstallReceiverAntennas', 'ChildContract1', 'ChildContract2', 'ChildContract3',
    'ChildClarionArm', 'ChildClarionProbes', 'ChildValteraProgram', 'ChildValteraRoad', 'ChildMarexSatellites',
    'ChildMarexHub',
)
CHECK_KINDS = ('EarnFed', 'UnlockTech', 'CraftOrBuy', 'InstallEquip', 'UnlockTechNode', 'InHotbar', 'OwnProgram',
               'VisitedSatellites', 'BuildCells')
REFUNDS = ('None', 'Base', 'Box', 'Burn')

# MegaProjectId: bitta inshootning burilgan variantlari alohida kod — sayt uchun hammasi bitta loyiha
_FARM, _ARRAY, _CATAPULT, _FINDER, _INTRO = ('SolarFarm', 'SolarArray', 'CargoCatapult', 'DirectionFindingArray',
                                             'Introduction')
PROJECTS = (
    _FARM, _ARRAY, _CATAPULT, _FINDER, _FINDER, _ARRAY, _ARRAY, _ARRAY, _CATAPULT, _INTRO, _INTRO, _INTRO,
    _ARRAY, _ARRAY, _CATAPULT, _CATAPULT, _CATAPULT, _CATAPULT, _FINDER, _FINDER, _FINDER,
    _ARRAY, _ARRAY, _ARRAY, _ARRAY, _CATAPULT, _CATAPULT, _CATAPULT, _CATAPULT, _FINDER, _FINDER, _FINDER, _FINDER,
)

_MAX_CODE = 127             # o'yin yangilanib yangi kod qo'shilsa ham o'qiladi ('#40' bo'lib)
_MAX_OFFERS = 32
_MAX_ACTIVE = 16
_MAX_LIST = 64
_MAX_FED = 1e15
_MAX_COORD = 10_000_000
_MIN_UNIX, _MAX_UNIX = 1.6e9, 4.1e9
_MAX_DURATION = 366 * 86400.0       # bundan uzuni — muddatsiz


def _code(names: tuple[str, ...], value: int) -> str:
    if value > _MAX_CODE:
        raise ParseError('kod g\'alati')
    return names[value] if value < len(names) else f'#{value}'


def _count(r: _Reader, limit: int) -> int:
    n = r.uvarint()
    if n > limit:
        raise ParseError('ro\'yxat juda uzun')
    return n


def _fed(r: _Reader) -> float:
    v = r.f64()
    if not 0 <= v <= _MAX_FED:
        raise ParseError('pul g\'alati')
    return round(v / 100.0, 2)


def _unix(r: _Reader) -> float | None:
    """Unix vaqt (soniya); 0 — belgilanmagan."""
    v = r.f64()
    if v <= 0:
        return None
    if not _MIN_UNIX <= v <= _MAX_UNIX:
        raise ParseError('vaqt g\'alati')
    return round(v, 3)


def _any_f64(r: _Reader) -> float:
    """f64, cheksizi ham: `r.f64()` uni xato deydi, "muddatsiz" esa shunday yozilgan bo'lishi mumkin."""
    r.need(8)
    v = struct.unpack_from('<d', r.b, r.p)[0]
    r.p += 8
    return v


def _deadline(r: _Reader) -> float | None:
    """Tugash vaqti. Muddatsiz kontraktda istalgan uzoq sana bo'lishi mumkin — butun xabarni yiqitmaydi."""
    v = _any_f64(r)
    if 0 < v < _MIN_UNIX:
        raise ParseError('vaqt g\'alati')
    return round(v, 3) if _MIN_UNIX <= v <= _MAX_UNIX else None


def _duration(r: _Reader) -> float:
    """Bajarish muddati (s); muddatsiz (0, manfiy yoki juda uzun) — 0."""
    v = _any_f64(r)
    return v if 0 < v <= _MAX_DURATION else 0.0


def _non_negative(r: _Reader) -> int:
    v = _i32(r)
    if v < -1:
        raise ParseError('manfiy son')
    return max(v, 0)        # -1 — "yo'q"


def _amounts(r: _Reader) -> list[dict]:
    out, seen = [], set()
    for _ in range(_count(r, _MAX_LIST)):
        item, raw = r.u8(), r.f64()
        if item >= len(ITEMS) or item in seen or not 0 <= raw <= _MAX_FED:
            raise ParseError('retsept g\'alati')
        seen.add(item)
        out.append({'code': ITEMS[item], 'qty': game_amount(item, raw)})
    return out


def _head(r: _Reader) -> dict:
    return {
        'company': _code(COMPANIES, r.u8()),
        'project': _code(PROJECTS, r.u8()),
        'template': _code(TEMPLATES, r.u8()),
        'stageType': r.u8(),
        'stageNumber': _non_negative(r),
    }


def _progress(r: _Reader) -> dict:
    out = {'reward': _fed(r), 'progressDelta': _non_negative(r), 'progress': _non_negative(r),
           'cap': _non_negative(r), 'x': _i32(r), 'y': _i32(r)}
    if abs(out['x']) > _MAX_COORD or abs(out['y']) > _MAX_COORD:
        raise ParseError('joy g\'alati')
    return out


def _offer(r: _Reader) -> dict:
    out = _head(r) | {'recipe': _amounts(r)} | _progress(r)
    out['fromBaseStorage'] = _bit(r)
    out['durationSeconds'] = _duration(r)
    out['objectiveTarget'] = _non_negative(r)
    return out


def _check(r: _Reader) -> dict:
    kind, item = _code(CHECK_KINDS, r.u8()), r.u8()
    if item >= len(ITEMS):
        raise ParseError('topshiriq g\'alati')
    return {'kind': kind, 'item': ITEMS[item], 'fed': _fed(r), 'done': _bit(r), 'tech': r.u8(),
            'count': _non_negative(r), 'progress': _non_negative(r)}


def _active(r: _Reader) -> dict:
    out = _head(r)
    out['instanceId'] = r.uid()
    out['recipe'] = _amounts(r)
    out['delivered'] = _amounts(r)
    out |= _progress(r)
    out['acceptedAt'], out['expiresAt'] = _unix(r), _deadline(r)
    out['deliveredCount'], out['deliveredFed'] = _non_negative(r), _fed(r)
    out['bonusCoef'] = _non_negative(r)
    out['fromBaseStorage'] = _bit(r)
    out['cancelRefund'] = _code(REFUNDS, r.u8())
    out['objectiveProgress'], out['objectiveTarget'] = _non_negative(r), _non_negative(r)
    out['checklist'] = [_check(r) for _ in range(_count(r, _MAX_LIST))]
    out['claimable'] = _bit(r)
    return out


def _totals(r: _Reader) -> dict[str, float]:
    return {_code(COMPANIES, r.u8()): _fed(r) for _ in range(_count(r, _MAX_LIST))}


def parse_contracts(b: bytes, start: int = 0) -> tuple[dict, int]:
    """`b[start]` dagi SCContractsState'ni o'qiydi: (holat, tugagan offset). Xato bo'lsa ParseError."""
    r = _Reader(b, start)
    if r.u8() != TYPE_CONTRACTS_STATE:
        raise ParseError('tur 28 emas')
    state = {
        'offers': [_offer(r) for _ in range(_count(r, _MAX_OFFERS))],
        'active': [_active(r) for _ in range(_count(r, _MAX_ACTIVE))],
        'totals': _totals(r),
        'mine': _totals(r),
        'seasonBoundary': _unix(r),
        'seasonEnd': _unix(r),
        'bonusAvailable': _bit(r),
        'bonusReadyAt': _unix(r),
        'bonusCoef': _non_negative(r),
    }
    return state, r.p


def find_contracts(frame: bytes) -> dict | None:
    """Freymdagi kontraktlar holati (bo'lmasa None).

    Xabar odatda alohida freym. Boshqa xabarlar bilan birga kelsa, freym ichidan qidiriladi — unda
    kamida bitta taklif yoki kontrakt va mavsum vaqti bo'lishi shart (tasodifiy moslikdan himoya).
    """
    if not frame or frame[0] == _TYPE_FIELD_CHUNKS:
        return None
    if frame[0] == TYPE_CONTRACTS_STATE:
        try:
            return parse_contracts(frame)[0]
        except (ParseError, struct.error):
            pass
    mark = bytes([TYPE_CONTRACTS_STATE])
    i = frame.find(mark, 1)
    while i != -1:
        try:
            state, _ = parse_contracts(frame, i)
            if (state['offers'] or state['active']) and state['seasonEnd']:
                return state
        except (ParseError, struct.error):
            pass
        i = frame.find(mark, i + 1)
    return None

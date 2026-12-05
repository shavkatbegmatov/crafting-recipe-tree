"""ERZ o'yin protokolining market qismi (faqat o'qish uchun).

O'yin serverga Socket.IO (Engine.IO v4) orqali shifrlanmagan WebSocket'da
ulanadi. Har bir hodisa `451-["m",{"_placeholder":true,...},N,M]` matn freymi
va undan keyingi binary freymdan iborat. Binary freym ichida bir yoki bir
nechta xabar ketma-ket turadi; har xabar 1 baytli tur raqami bilan boshlanadi.

Tur raqamlari o'yin metadata'sidagi `SC*` klasslar tartibiga mos keladi
(2=SCPing, 13=SCUserInfo, 33=SCClanList, 71=SCMarketBestOrders, ...).

SCMarketBestOrders (71) tuzilishi (little-endian):
    u8   type = 71
    u8   bazalar soni
    har baza:
        uuid  base_id                    (masalan Dia = d1a00000-0000-4000-8000-000000000003)
        u8    itemlar soni
        har item:
            u8  item_id                  (ITEMS ro'yxatidagi indeks)
            u8  ask soni, keyin ask order'lar (eng arzondan)
            u8  bid soni, keyin bid order'lar (eng qimmatdan)
    order:
        uuid   order_id
        uuid   user_id                   (NPC kompaniyada nol)
        u8+str egasi nomi (UTF-8)
        f64    miqdor  (1/100 kg)
        f64    narx    (1/100 ₣ / kg)
        u8     NPC flag; 1 bo'lsa keyin u8 kompaniya raqami

SCUserInfo (13) — foydalanuvchi holati, kirishda va keyin ham vaqti-vaqti bilan keladi.
Ichida o'yinchiga ma'lum hablar ro'yxati (`knownBases`) bor — hab nomlari shundan olinadi:
    u8   hablar soni
    har hab:
        uuid   base_id
        u8+str inglizcha nom             (masalan "Carpo Marex Hub")
        u8     0/1; 1 bo'lsa keyin u8+str ruscha nom ("Хаб «Марекс», Карпо")
        u8     0/1 (ma'nosi noma'lum)
    keyin knownRegionIds: u8 soni + u8+str har biri (karpo, dia, corda, ...)
    keyin homeBaseId: u8 0/1; 1 bo'lsa uuid — o'yinchining uy bazasi
Ro'yxatdan oldin minedTotals (u8 soni + u8 item, f64 jami qazilgan) turadi — bu ombor EMAS.
Xabarning qolgan qismi murakkab, shuning uchun ro'yxat freym ichidan qat'iy tekshiruv bilan qidiriladi.

SCBotInventory (54) — bot yukining o'zgarishi (patch: faqat o'zgargan itemlar):
    u8 type = 54, uuid bot_id, u8 1, u8 soni, har biri: u8 item_id, f64 miqdor (1/100 kg)

SCUserBaseInventory (22) — baza ombori. TUZILISHI HALI TASDIQLANMAGAN (namuna yo'q), 54 ga
o'xshatib taxmin qilingan: u8 type = 22, [uuid base_id], u8 patch 0/1, u8 soni, har biri u8 item_id + f64.
Shu sababli recorder 22 (va 8 — SCInitGameplay) freymlarini `data/raw/` ga xom holda ham yozib qo'yadi.
"""
from __future__ import annotations

import math
import struct
import uuid

# O'yindagi ItemType enum tartibi (metadata'dan olingan, o'yin 5.23.0).
ITEMS = [
    'Fed', 'Cred', 'Erzc', 'WasteRock', 'MeteoricIron', 'Platinum', 'Iridium', 'Rhodium', 'Chalcopyrite',
    'Molybdenite', 'Cobaltite', 'Bismuth', 'Apatite', 'Triphylite', 'Xenotime', 'Monazite', 'Alumite', 'Quartz',
    'Beryl', 'Zircon', 'CarbonMass', 'Graphite', 'Diamond', 'Water', 'Salt', 'Borate', 'CarbonDioxide', 'Ammonia',
    'Methane', 'NobleGases', 'MagneticMass', 'Coltan', 'Wolframite', 'Uraninite', 'Plastic', 'Elastomer',
    'Fertilizer', 'ThermoFuel', 'PlasmaFuel', 'CryoFuel', 'Chemicals', 'Propellant', 'Block', 'RoadSector',
    'MilitaryBlock', 'EnergyBlock', 'SmallBuildPack', 'MediumBuildPack', 'LargeBuildPack', 'Filter',
    'Electronics', 'AtmoTank', 'HyperCap', 'IonicCircuit', 'Magnet', 'Superconductor', 'MiningCharge',
    'ThermoAmmo', 'AcidAmmo', 'PiezoAmmo', 'IonicAmmo', 'PlasmaCharge', 'GasCharge', 'Cargo', 'Hull', 'BodyBus',
    'BodyCargo', 'BodyFighter', 'LaserGun', 'Drill', 'Impactor', 'Cutter', 'LaserDrill', 'Centrifuge',
    'Dehydrator', 'Evaporator', 'GasCatcher', 'Degasser', 'ElectroSep', 'Screen', 'Battery', 'LaserScanner',
    'AcidGun', 'ThermoGun', 'PiezoGun', 'IonicGun', 'HeavyHull', 'AcidHull', 'ThermoReactor', 'PlasmaReactor',
    'CryoReactor', 'IonicJet', 'ThermoJet', 'Accumulator', 'MagSep', 'PlasmaCentrifuge', 'VibroFlotator',
    'ResoSeparator', 'ElectroOsmotic', 'Pyrolyzer', 'CryoCondenser', 'Leacher', 'SpectroScanner', 'Compactor',
    'CryoCargo', 'LaserCargo', 'LaserBattery', 'LaserGenerator', 'PlasmaJet', 'CryoComputer', 'CryoGun',
    'GeoRadar', 'BotRadar', 'Drill2', 'Gun', 'Jet',
]
ITEM_ID = {name: i for i, name in enumerate(ITEMS)}

# Market gridining "Ресурсы" bo'limi aynan shu tartibda (6 ustun).
RESOURCES = ITEMS[ITEM_ID['WasteRock']:ITEM_ID['Uraninite'] + 1]

TYPE_INIT_GAMEPLAY = 8
TYPE_USER_INFO = 13
TYPE_USER_INVENTORY = 21          # u8 type + f64 fed + f64 cred + f64 erzc = 25 bayt
TYPE_USER_BASE_INVENTORY = 22
TYPE_BOT_INVENTORY = 54
TYPE_MARKET_BEST_ORDERS = 71
USER_INVENTORY_LEN = 25

_MAX_KNOWN_BASES = 64
_MAX_NAME_LEN = 64
_MAX_BASES = 32
_MAX_ORDERS_PER_SIDE = 64


class ParseError(ValueError):
    pass


class _Reader:
    __slots__ = ('b', 'p')

    def __init__(self, b: bytes, p: int = 0):
        self.b, self.p = b, p

    def need(self, n: int):
        if self.p + n > len(self.b):
            raise ParseError('qisqa xabar')

    def u8(self) -> int:
        self.need(1)
        v = self.b[self.p]
        self.p += 1
        return v

    def f64(self) -> float:
        self.need(8)
        v = struct.unpack_from('<d', self.b, self.p)[0]
        self.p += 8
        if not math.isfinite(v):
            raise ParseError('noto\'g\'ri son')
        return v

    def uid(self) -> str:
        self.need(16)
        v = uuid.UUID(bytes=bytes(self.b[self.p:self.p + 16]))
        self.p += 16
        return str(v)

    def string(self) -> str:
        n = self.u8()
        self.need(n)
        raw = bytes(self.b[self.p:self.p + n])
        self.p += n
        try:
            return raw.decode('utf-8')
        except UnicodeDecodeError as e:
            raise ParseError('nom UTF-8 emas') from e


def _order(r: _Reader) -> dict:
    order_id = r.uid()
    user_id = r.uid()
    owner = r.string()
    amount = r.f64()
    price = r.f64()
    if amount < 0 or price <= 0:
        raise ParseError('manfiy narx/miqdor')
    fed = r.u8()
    if fed > 1:
        raise ParseError('NPC flag 0/1 emas')
    company = r.u8() if fed else None
    return {
        'order_id': order_id,
        'user_id': user_id,
        'owner': owner,
        'amount_kg': amount / 100.0,
        'price': price / 100.0,
        'npc_company': company,
    }


def parse_best_orders(b: bytes, start: int = 0) -> tuple[list[dict], int]:
    """`b[start]` dan boshlanadigan SCMarketBestOrders xabarini o'qiydi.

    Qaytaradi: (bazalar ro'yxati, xabar tugagan offset). Xato bo'lsa ParseError.
    """
    r = _Reader(b, start)
    if r.u8() != TYPE_MARKET_BEST_ORDERS:
        raise ParseError('tur 71 emas')
    n_bases = r.u8()
    if not 1 <= n_bases <= _MAX_BASES:
        raise ParseError('bazalar soni g\'alati')
    bases = []
    for _ in range(n_bases):
        base_id = r.uid()
        items = []
        seen = set()
        for _ in range(r.u8()):
            iid = r.u8()
            if iid >= len(ITEMS) or iid in seen:
                raise ParseError('noma\'lum item')
            seen.add(iid)
            n_ask = r.u8()
            if n_ask > _MAX_ORDERS_PER_SIDE:
                raise ParseError('ask soni g\'alati')
            asks = [_order(r) for _ in range(n_ask)]
            n_bid = r.u8()
            if n_bid > _MAX_ORDERS_PER_SIDE:
                raise ParseError('bid soni g\'alati')
            bids = [_order(r) for _ in range(n_bid)]
            items.append({'item_id': iid, 'item': ITEMS[iid], 'asks': asks, 'bids': bids})
        bases.append({'base_id': base_id, 'items': items})
    return bases, r.p


def _flag(r: _Reader) -> int:
    v = r.u8()
    if v > 1:
        raise ParseError('bayroq 0/1 emas')
    return v


def _name(r: _Reader) -> str:
    s = r.string()
    if not s or len(s) > _MAX_NAME_LEN or not s.isprintable():
        raise ParseError('nom g\'alati')
    return s


def parse_known_bases(b: bytes, start: int) -> tuple[list[dict], int]:
    """`b[start]` dan boshlanadigan knownBases ro'yxatini o'qiydi (SCUserInfo ichida).

    Qat'iylik uchun ro'yxatdan keyingi knownRegionIds ham tekshiriladi.
    Qaytaradi: ([{base_id, name_en, name_ru}], ro'yxat tugagan offset). Xato bo'lsa ParseError.
    """
    bases, end, _ = _parse_user_info_tail(b, start)
    return bases, end


def _parse_user_info_tail(b: bytes, start: int) -> tuple[list[dict], int, int]:
    """knownBases + knownRegionIds. Qaytaradi: (hablar, ro'yxat tugagan offset, regionlar tugagan offset)."""
    r = _Reader(b, start)
    n = r.u8()
    if not 1 <= n <= _MAX_KNOWN_BASES:
        raise ParseError('hablar soni g\'alati')
    bases, seen = [], set()
    for _ in range(n):
        base_id = r.uid()
        if base_id in seen:
            raise ParseError('hab takrorlandi')
        seen.add(base_id)
        name_en = _name(r)
        name_ru = _name(r) if _flag(r) else None
        _flag(r)
        bases.append({'base_id': base_id, 'name_en': name_en, 'name_ru': name_ru})
    end = r.p
    for _ in range(r.u8()):
        region = r.string()
        if not region or len(region) > 32 or not (region.isascii() and region.isprintable()):
            raise ParseError('region id g\'alati')
    return bases, end, r.p


def _home_base_id(b: bytes, p: int, known_ids: set[str]) -> str | None:
    """knownRegionIds'dan keyingi homeBaseId (u8 0/1 + uuid). Faqat ma'lum hablardan biri bo'lsa qabul qilinadi."""
    try:
        r = _Reader(b, p)
        if r.u8() != 1:
            return None
        home = r.uid()
    except (ParseError, IndexError, struct.error):
        return None
    return home if home in known_ids else None


def find_user_info(frame: bytes) -> dict | None:
    """SCUserInfo freymidan hablar ro'yxati va uy bazasini topadi: {'bases': [...], 'home_base_id': str|None}.

    Xabar freym boshida turadi; ro'yxat uning ichidan qidiriladi va faqat to'liq, qat'iy
    tekshiruvdan o'tgani olinadi. Bir nechta nomzod chiqsa — eng uzuni. Topilmasa None.
    """
    if frame[:1] != bytes([TYPE_USER_INFO]):
        return None
    best: tuple[list[dict], int] | None = None
    for i in range(1, len(frame) - 18):
        if not 1 <= frame[i] <= _MAX_KNOWN_BASES:
            continue
        try:
            bases, _, regions_end = _parse_user_info_tail(frame, i)
        except (ParseError, IndexError, struct.error):
            continue
        if best is None or len(bases) > len(best[0]):
            best = (bases, regions_end)
    if best is None:
        return None
    bases, regions_end = best
    return {'bases': bases, 'home_base_id': _home_base_id(frame, regions_end, {b['base_id'] for b in bases})}


def find_known_bases(frame: bytes) -> list[dict]:
    """SCUserInfo freymidan o'yinchiga ma'lum hablar ro'yxatini topadi (topilmasa — bo'sh ro'yxat)."""
    info = find_user_info(frame)
    return info['bases'] if info else []


_MAX_STORAGE_ITEMS = 200
_MAX_AMOUNT = 1e14  # 1/100 kg birligida — 1 trln kg


def _is_uuid4(b: bytes, p: int) -> bool:
    return len(b) >= p + 16 and b[p + 6] >> 4 == 4 and b[p + 8] >> 6 == 2


def _item_amounts(r: _Reader) -> dict[str, float]:
    n = r.u8()
    if n > _MAX_STORAGE_ITEMS:
        raise ParseError('itemlar soni g\'alati')
    items: dict[str, float] = {}
    for _ in range(n):
        iid = r.u8()
        if iid >= len(ITEMS) or ITEMS[iid] in items:
            raise ParseError('noma\'lum yoki takroriy item')
        amount = r.f64()
        if not 0 <= amount <= _MAX_AMOUNT:
            raise ParseError('miqdor g\'alati')
        items[ITEMS[iid]] = round(amount / 100.0, 2)
    return items


def parse_base_inventory(b: bytes, start: int = 0) -> tuple[dict, int]:
    """`b[start]` dagi SCUserBaseInventory (22) ni o'qiydi — TAXMINIY tuzilish (modul izohiga qarang).

    Avval `uuid base_id` bilan variant, bo'lmasa base_id'siz variant sinab ko'riladi.
    Qaytaradi: ({base_id: str|None, patch: bool, items: {ItemCode: kg}}, tugagan offset).
    """
    if b[start:start + 1] != bytes([TYPE_USER_BASE_INVENTORY]):
        raise ParseError('tur 22 emas')
    errors = []
    for with_id in (True, False):
        r = _Reader(b, start + 1)
        try:
            base_id = None
            if with_id:
                if not _is_uuid4(b, r.p):
                    raise ParseError('uuid emas')
                base_id = r.uid()
            patch = _flag(r)
            items = _item_amounts(r)
            return {'base_id': base_id, 'patch': bool(patch), 'items': items}, r.p
        except (ParseError, IndexError, struct.error) as e:
            errors.append(str(e))
    raise ParseError('; '.join(errors))


def message_starts(frame: bytes) -> list[int]:
    """Freym ichidagi xabar boshlari, uzunligi aniq bo'lgan xabarlar bo'yicha.

    Hozircha faqat SCUserInventory (21, 25 bayt) dan keyingi xabar boshi ma'lum.
    """
    starts = [0]
    if frame[:1] == bytes([TYPE_USER_INVENTORY]) and len(frame) > USER_INVENTORY_LEN:
        starts.append(USER_INVENTORY_LEN)
    return starts


def find_base_inventories(frame: bytes) -> list[dict]:
    """Freymdagi SCUserBaseInventory xabarlarini topadi (qat'iy tekshiruvdan o'tganlarini)."""
    found = []
    for p in message_starts(frame):
        if frame[p:p + 1] != bytes([TYPE_USER_BASE_INVENTORY]):
            continue
        try:
            inv, _ = parse_base_inventory(frame, p)
        except ParseError:
            continue
        found.append(inv)
    return found


def has_message_type(frame: bytes, types: set[int]) -> bool:
    """Freymda (ma'lum xabar boshlarida) shu turlardan biri bormi — xom yozib qo'yish uchun."""
    return any(p < len(frame) and frame[p] in types for p in message_starts(frame))


def find_market_messages(frame: bytes) -> list[list[dict]]:
    """Binary freym ichidan barcha SCMarketBestOrders xabarlarini topadi.

    Xabar odatda freym boshida turadi; bo'lmasa freym bo'ylab qidiriladi va
    faqat to'liq, qat'iy tekshiruvdan o'tgan xabarlar qabul qilinadi.
    """
    found = []
    candidates = [0] if frame[:1] == b'G' else []
    if b'G' in frame[1:]:
        i = frame.find(b'G', 1)
        while i != -1:
            candidates.append(i)
            i = frame.find(b'G', i + 1)
    end = -1
    for i in candidates:
        if i < end or i + 19 > len(frame):
            continue
        try:
            bases, end_i = parse_best_orders(frame, i)
        except (ParseError, IndexError, struct.error):
            continue
        if any(bs['items'] for bs in bases):
            found.append(bases)
            end = end_i
    return found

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
        f64    miqdor  (o'yin birligi: kg itemda 1/100 kg, dona itemda dona — pastga qarang)
        f64    narx    (1/100 ₣ bir birlik uchun: ₣/kg yoki ₣/dona)
        u8     NPC flag; 1 bo'lsa keyin u8 kompaniya raqami

Miqdor birligi o'yin qoidalaridagi `ItemProps.pointPos` bo'yicha: xomashyo va materiallar (Plastic,
Fuel, ...) — pointPos 2, ya'ni son / 100 = kg; bloklar, itemlar va modullar (Block dan boshlab) —
pointPos 0, ya'ni dona. Recorder hamma miqdorni shu "o'yindagi ko'rinish" birligida saqlaydi va
saytga `units: 2` bilan yuboradi (`PIECE_ITEMS`).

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

SCBotInventory (54) va SCUserBaseInventory (22) — InventoryValues: bot yuki / baza ombori.
    u8 type, uuid bot_id / base_id, u8 tur:
        0 (InventoryValuesFull):    u8 soni (= ITEMS soni) + shuncha f64 — har item o'z indeksida
        1 (InventoryValuesPartial): u8 soni + har biri u8 item_id, f64 — faqat o'zgarganlar
Baza omborlari (22, to'liq holat) o'yinga kirishda SCInitGameplay (8) freymi ichida hamma bazalar
uchun keladi (2026-12-06 da tasdiqlangan); ombor oynasini ochish alohida xabar yubormaydi.
Freym ichidagi xabarlar uzunligi yozilmagani uchun 22 freym bo'ylab qat'iy tekshiruv bilan qidiriladi.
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

# Dona bilan sanaladigan itemlar (ItemProps.pointPos = 0): Block dan oxirigacha. Qolganlari kg.
# Sayt tomonida ham shu ro'yxat bor (backend com.crafttree.util.GameUnits).
PIECE_ITEMS = frozenset(ITEMS[ITEM_ID['Block']:])
# Recorder saytga yuboradigan miqdor birligi versiyasi (1 — hammasi 1/100 bo'lgan eski usul)
UNITS_VERSION = 2


def is_piece(code: str) -> bool:
    return code in PIECE_ITEMS


def game_amount(item_id: int, raw: float) -> float:
    """Protokoldagi butun son → o'yindagi ko'rinish: dona itemda dona, qolganida kg."""
    return raw if ITEMS[item_id] in PIECE_ITEMS else round(raw / 100.0, 2)

# Market gridining "Ресурсы" bo'limi aynan shu tartibda (6 ustun).
RESOURCES = ITEMS[ITEM_ID['WasteRock']:ITEM_ID['Uraninite'] + 1]

TYPE_INIT_GAMEPLAY = 8
TYPE_USER_INFO = 13
TYPE_USER_INVENTORY = 21          # u8 type + f64 fed + f64 cred + f64 erzc = 25 bayt
TYPE_USER_BASE_INVENTORY = 22
TYPE_BOT_INVENTORY = 54
TYPE_MARKET_BEST_ORDERS = 71
TYPE_NOTIFICATIONS_FULL = 76
TYPE_NOTIFICATION_UPSERT = 77
TYPE_NOTIFICATION_REMOVE = 78
NOTIF_MARKET_DEALS = 3
USER_INVENTORY_LEN = 25

_MAX_KNOWN_BASES = 64
_MAX_NAME_LEN = 64
_MAX_BASES = 32
_MAX_ORDERS_PER_SIDE = 64
_MAX_DEAL_BASES = 32
_MAX_DEALS_PER_BASE = 256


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

    def uvarint(self) -> int:
        val = 0
        shift = 0
        for _ in range(5):
            b = self.u8()
            val |= (b & 0x7F) << shift
            if not (b & 0x80):
                return val
            shift += 7
        raise ParseError('uvarint juda uzun')


def _order(r: _Reader, item_id: int) -> dict:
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
        'amount_kg': game_amount(item_id, amount),   # kg yoki dona (PIECE_ITEMS)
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
        # Hab id'lari UUID v4 ko'rinishida; boshqa xabarni market deb o'qib yuborishdan saqlaydi
        if not _is_uuid4(b, r.p):
            raise ParseError('hab id UUID v4 emas')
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
            asks = [_order(r, iid) for _ in range(n_ask)]
            n_bid = r.u8()
            if n_bid > _MAX_ORDERS_PER_SIDE:
                raise ParseError('bid soni g\'alati')
            bids = [_order(r, iid) for _ in range(n_bid)]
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
_MAX_AMOUNT = 1e14  # protokol birligida (1/100 kg yoki dona)
INV_FULL = 0
INV_PARTIAL = 1


def _is_uuid4(b: bytes, p: int) -> bool:
    return len(b) >= p + 16 and b[p + 6] >> 4 == 4 and b[p + 8] >> 6 == 2


def _amount(r: _Reader) -> float:
    amount = r.f64()
    if not 0 <= amount <= _MAX_AMOUNT:
        raise ParseError('miqdor g\'alati')
    return amount


def _full_values(r: _Reader) -> dict[str, float]:
    """InventoryValuesFull: zich massiv, har item o'z indeksida. Nol miqdorlar tashlab ketiladi."""
    n = r.u8()
    # O'yin yangilanib oxiriga item qo'shsa, n kattaroq bo'ladi — noma'lumlari e'tiborsiz qoladi
    if not len(ITEMS) <= n <= _MAX_STORAGE_ITEMS:
        raise ParseError('itemlar soni g\'alati')
    items: dict[str, float] = {}
    for iid in range(n):
        amount = _amount(r)
        if amount > 0 and iid < len(ITEMS):
            items[ITEMS[iid]] = game_amount(iid, amount)
    return items


def _partial_values(r: _Reader) -> dict[str, float]:
    """InventoryValuesPartial: faqat o'zgargan itemlar (0 — item tugagan)."""
    n = r.u8()
    if not 1 <= n <= len(ITEMS):
        raise ParseError('itemlar soni g\'alati')
    items: dict[str, float] = {}
    for _ in range(n):
        iid = r.u8()
        if iid >= len(ITEMS) or ITEMS[iid] in items:
            raise ParseError('noma\'lum yoki takroriy item')
        items[ITEMS[iid]] = game_amount(iid, _amount(r))
    return items


def parse_base_inventory(b: bytes, start: int = 0) -> tuple[dict, int]:
    """`b[start]` dagi SCUserBaseInventory (22) ni o'qiydi (modul izohiga qarang).

    Qaytaradi: ({base_id: str, patch: bool, items: {ItemCode: kg yoki dona}}, tugagan offset).
    """
    r = _Reader(b, start)
    if r.u8() != TYPE_USER_BASE_INVENTORY:
        raise ParseError('tur 22 emas')
    if not _is_uuid4(b, r.p):
        raise ParseError('baza id UUID v4 emas')
    base_id = r.uid()
    kind = r.u8()
    if kind == INV_FULL:
        items = _full_values(r)
    elif kind == INV_PARTIAL:
        items = _partial_values(r)
    else:
        raise ParseError('InventoryValues turi noma\'lum')
    return {'base_id': base_id, 'patch': kind == INV_PARTIAL, 'items': items}, r.p


def message_starts(frame: bytes) -> list[int]:
    """Freym ichidagi xabar boshlari, uzunligi aniq bo'lgan xabarlar bo'yicha.

    Hozircha faqat SCUserInventory (21, 25 bayt) dan keyingi xabar boshi ma'lum.
    """
    starts = [0]
    if frame[:1] == bytes([TYPE_USER_INVENTORY]) and len(frame) > USER_INVENTORY_LEN:
        starts.append(USER_INVENTORY_LEN)
    return starts


def parse_user_inventory(frame: bytes) -> dict | None:
    """SCUserInventory (21): o'yinchining joriy valyutalari (Fed = ₣, Cred, Erzc).

    O'yin balansni freym boshida 25 baytli xabarda yuboradi (`u8 21 | 3 × f64`);
    `fed` 1/100 ₣ birligida keladi. Noto'g'ri yoki manfiy bo'lsa None.
    """
    if len(frame) < USER_INVENTORY_LEN or frame[0] != TYPE_USER_INVENTORY:
        return None
    vals = struct.unpack_from('<3d', frame, 1)
    if not all(math.isfinite(v) and 0.0 <= v <= _MAX_AMOUNT for v in vals):
        return None
    return {'fed': round(vals[0] / 100.0, 2), 'cred': round(vals[1], 2), 'erzc': round(vals[2], 2)}


def find_base_inventories(frame: bytes, known_base_ids: set[str] | frozenset = frozenset()) -> list[dict]:
    """Freymdagi SCUserBaseInventory xabarlarini topadi (freym bo'ylab, qat'iy tekshiruv bilan).

    To'liq holat (116 ta miqdor ketma-ket) tasodifan mos kelmaydi — har qanday UUID v4 bazasi
    uchun qabul qilinadi. Qisqa patch esa boshqa xabarlar ichida tasodifan "topilishi" mumkin
    (masalan bot id'lari bilan), shuning uchun faqat o'yinchiga ma'lum hablar uchun olinadi.
    """
    found = []
    marker = bytes([TYPE_USER_BASE_INVENTORY])
    end = -1
    i = frame.find(marker)
    while i != -1:
        if i >= end and _is_uuid4(frame, i + 1):
            try:
                inv, end_i = parse_base_inventory(frame, i)
            except (ParseError, IndexError, struct.error):
                inv = None
            if inv and (not inv['patch'] or inv['base_id'] in known_base_ids):
                found.append(inv)
                end = end_i
        i = frame.find(marker, i + 1)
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


def parse_market_deals_notification(b: bytes, start: int = 0) -> tuple[dict, int]:
    """`b[start]` dagi NotificationMarketDeals (tur 3) ni o'qiydi.

    Format: u8 subtype(3) | uuid4 id | u8 removable | u8 attention | uvarint n_bases
    -> har baza: u8 has_id(+uuid4) | u8 has_en(+str) | u8 has_ru(+str) | uvarint n_deals
    -> har bitim: uuid4 order_id | u8 item_id | f64 price_raw | f64 qty_raw | f64 fed_raw
    -> oxirida f64 cashback_raw.
    """
    r = _Reader(b, start)
    if r.u8() != NOTIF_MARKET_DEALS:
        raise ParseError('bildirishnoma turi 3 emas')
    if not _is_uuid4(b, r.p):
        raise ParseError('bildirishnoma id UUID v4 emas')
    notif_id = r.uid()
    _flag(r)  # removable
    _flag(r)  # attention
    n_bases = r.uvarint()
    if not 1 <= n_bases <= _MAX_DEAL_BASES:
        raise ParseError('bitim bazalari soni g\'alati')
    bases = []
    total_deals = 0
    for _ in range(n_bases):
        has_id = _flag(r)
        if has_id:
            if not _is_uuid4(b, r.p):
                raise ParseError('baza id UUID v4 emas')
            base_id = r.uid()
        else:
            base_id = None
        name_en = _name(r) if _flag(r) else None
        name_ru = _name(r) if _flag(r) else None
        if base_id is None and name_en is None and name_ru is None:
            raise ParseError('baza ma\'lumoti bo\'sh')
        n_deals = r.uvarint()
        if n_deals > _MAX_DEALS_PER_BASE:
            raise ParseError('bitimlar soni g\'alati')
        deals = []
        for _ in range(n_deals):
            if not _is_uuid4(b, r.p):
                raise ParseError('order id UUID v4 emas')
            order_id = r.uid()
            iid = r.u8()
            if iid >= len(ITEMS):
                raise ParseError('noma\'lum item')
            price_raw = r.f64()
            qty_raw = r.f64()
            fed_raw = r.f64()
            if not (0.0 < price_raw <= _MAX_AMOUNT):
                raise ParseError('bitim narxi noto\'g\'ri')
            if qty_raw == 0.0 or abs(qty_raw) > _MAX_AMOUNT or abs(fed_raw) > _MAX_AMOUNT:
                raise ParseError('bitim miqdori/summasi noto\'g\'ri')
            if (qty_raw < 0 and fed_raw < 0) or (qty_raw > 0 and fed_raw > 0):
                raise ParseError('bitim ishorasi mos emas')
            deals.append({
                'order_id': order_id,
                'item_id': iid,
                'code': ITEMS[iid],
                'side': 'ask' if qty_raw < 0 else 'bid',
                'price': round(price_raw / 100.0, 2),
                'qty': game_amount(iid, abs(qty_raw)),
                'fed': round(abs(fed_raw) / 100.0, 2),
            })
        total_deals += len(deals)
        bases.append({'base_id': base_id, 'name_en': name_en, 'name_ru': name_ru, 'deals': deals})
    if total_deals == 0:
        raise ParseError('bitimlar bo\'sh')
    cashback_raw = r.f64()
    if not (0.0 <= cashback_raw <= _MAX_AMOUNT):
        raise ParseError('cashback noto\'g\'ri')
    return {
        'id': notif_id,
        'bases': bases,
        'cashback': round(cashback_raw / 100.0, 2),
    }, r.p


def find_market_deals_events(frame: bytes) -> list[dict]:
    """Freymdan NotificationMarketDeals (upsert/full/empty/remove) hodisalarini topadi."""
    if not frame:
        return []
    events: list[dict] = []
    consumed: list[tuple[int, int]] = []

    # 1. Jonli SCNotificationUpsert (0x4d 0x03) + beforeId (u8 0 yoki u8 1 + uuid4)
    marker_upsert = bytes([TYPE_NOTIFICATION_UPSERT, NOTIF_MARKET_DEALS])
    pos = frame.find(marker_upsert)
    while pos != -1:
        if any(a <= pos < b for a, b in consumed):
            pos = frame.find(marker_upsert, pos + 1)
            continue
        try:
            notif, end = parse_market_deals_notification(frame, pos + 1)
            if end >= len(frame):
                raise ParseError('beforeId yo\'q')
            has_before = frame[end]
            if has_before == 0:
                end_full = end + 1
            elif has_before == 1 and end + 17 <= len(frame) and _is_uuid4(frame, end + 1):
                end_full = end + 17
            else:
                raise ParseError('beforeId noto\'g\'ri')
        except (ParseError, IndexError, struct.error):
            pos = frame.find(marker_upsert, pos + 1)
            continue
        consumed.append((pos, end_full))
        events.append({'kind': 'upsert', **notif})
        pos = frame.find(marker_upsert, end_full)

    # 2. SCNotificationsFull (76) yoki SCInitGameplay (8) ichidagi NotificationMarketDeals
    starts = message_starts(frame)
    has_full_or_init = any(p < len(frame) and frame[p] in (TYPE_INIT_GAMEPLAY, TYPE_NOTIFICATIONS_FULL)
                           for p in starts)
    if has_full_or_init:
        found_full = False
        i = frame.find(NOTIF_MARKET_DEALS)
        while i != -1:
            if any(a <= i < b for a, b in consumed):
                i = frame.find(NOTIF_MARKET_DEALS, i + 1)
                continue
            if i + 19 < len(frame) and _is_uuid4(frame, i + 1) and frame[i + 17] <= 1 and frame[i + 18] <= 1:
                try:
                    notif, end = parse_market_deals_notification(frame, i)
                except (ParseError, IndexError, struct.error):
                    notif = None
                if notif is not None:
                    consumed.append((i, end))
                    events.append({'kind': 'full', **notif})
                    found_full = True
                    i = frame.find(NOTIF_MARKET_DEALS, end)
                    continue
            i = frame.find(NOTIF_MARKET_DEALS, i + 1)
        if not found_full:
            if any(p < len(frame) and frame[p] == TYPE_NOTIFICATIONS_FULL for p in starts):
                events.append({'kind': 'full_empty'})
            elif frame[:1] == bytes([TYPE_INIT_GAMEPLAY]):
                events.append({'kind': 'init_empty'})

    # 3. SCNotificationRemove (78): 0x4e | uuid4 (17 bayt)
    for p in starts:
        if p + 17 == len(frame) and frame[p] == TYPE_NOTIFICATION_REMOVE and _is_uuid4(frame, p + 1):
            events.append({'kind': 'remove', 'id': str(uuid.UUID(bytes=bytes(frame[p + 1:p + 17])))})

    return events


# --- xarita (SCFieldChunkFullData, 46) ----------------------------------------------------
#
# 2e | u16 cx | u16 cy | 80 08 + 1024 bayt visible | 80 08 + 1024 bayt terrain | ...
# (80 08 — LEB128 uzunlik = 1024). Chunk — 32x32 hujayra, dunyo hujayrasi = (cx*32 + i%32, cy*32 + i//32).
# Qiymat — o'yindagi Cell enum kodi (Regolith=17, DenseOre=24, WaterIce=27, Protofluid=45).
# visible — old qatlam, hozir turgan narsa: 1 = Empty (qazilgan tunnel, g'or), 7 = Darkness (hali
# ko'rilmagan); terrain — orqa qatlam: bo'sh hujayra tubidagi jins, 11 = Back (jinssiz fon).
# Xabar odatda 44 (SCCameraMove) freymi ichida keladi.

# Yo'ldoshlar (regionlar) — dunyo chunk to'rida har biri o'z to'rtburchagi. Ro'yxat SCInitGameplay (8)
# ichida (oldidan u8 soni, o'yin 5.23.0 da 11 ta), har biri:
#   u8+str id | u8+str inglizcha nom | u8 0/1 (+ u8+str ruscha nom) | u8+str id
#   | i32 x | i32 y | i32 w | i32 h (chunk'larda) | LEB128 uzunlik + w×h bitli shakl
#   | u8 PvP | f32 jins qazish koeffitsienti | f32 (noma'lum) | i32 gx | i32 gy (global xaritada)
#   | u8 soni + u8+str qo'shnilar | u8 soni + u8 ItemType minerallar | u8 soni + u8 ItemType kamyoblari
#   | f32 gravitatsiya (0 — yo'q)
# Sayt hozircha jadvaldan foydalanadi (frontend/src/utils/mapSatellites.ts, 2026-12-06 yozuvidan olingan).

TYPE_FIELD_CHUNK_FULL = 46
CHUNK_SIZE = 32
CHUNK_CELLS = CHUNK_SIZE * CHUNK_SIZE
_CHUNK_LEN = b'\x80\x08'
_MAX_CELL_CODE = 64        # Cell enum'da 45 ta qiymat; kattasi uchrasa — bu chunk emas
_MAX_CHUNK_COORD = 4096


def find_map_chunks(frame: bytes) -> list[dict]:
    """Freymdagi to'liq chunk'lar: [{'x', 'y', 'terrain': bytes, 'visible': bytes}] (bir chunk bir marta)."""
    found: dict[tuple[int, int], dict] = {}
    i = frame.find(_CHUNK_LEN)
    while i >= 0:
        start = i - 5
        end = i + 4 + 2 * CHUNK_CELLS
        if (start >= 0 and frame[start] == TYPE_FIELD_CHUNK_FULL and end <= len(frame)
                and frame[i + 2 + CHUNK_CELLS:i + 4 + CHUNK_CELLS] == _CHUNK_LEN):
            cx, cy = struct.unpack_from('<HH', frame, start + 1)
            visible = bytes(frame[i + 2:i + 2 + CHUNK_CELLS])
            terrain = bytes(frame[i + 4 + CHUNK_CELLS:end])
            if (cx < _MAX_CHUNK_COORD and cy < _MAX_CHUNK_COORD
                    and max(terrain) < _MAX_CELL_CODE and max(visible) < _MAX_CELL_CODE):
                found[(cx, cy)] = {'x': cx, 'y': cy, 'terrain': terrain, 'visible': visible}
                i = frame.find(_CHUNK_LEN, end)
                continue
        i = frame.find(_CHUNK_LEN, i + 1)
    return list(found.values())


# --- botlar yo'li ------------------------------------------------------------------------
#
# SCChunkingTickUpdateChunkUpdateInfo (49) — chunk'dagi hodisalar (`evs`). Bot bir hujayradan
# qo'shnisiga o'tganda (hodisa turi 4):
#   04 | u8 | uuid bot | i32 x0 | i32 y0 | i32 w0 | i32 h0 | i32 x1 | i32 y1 | i32 w1 | i32 h1 | f32 qadam (s)
# Bu xabarda (x, y) — botning `w × h` (odatda 3 × 3) to'rtburchagining chap-yuqori burchagi;
# `SCBotListDynamicPatch` (17) va o'yin interfeysi esa markazni (`x + w // 2, y + h // 2`) beradi,
# shuning uchun qadamlar markazga keltiriladi.
# Xabar kamera ko'rib turgan chunk'lar uchun keladi (bot chegarada bo'lsa — ikki chunk uchun, takror),
# odatda 44 (SCCameraMove) freymi ichida. O'yinchining o'z botlari: SCBotInventory (54) va
# SCBotExtractionInfo (55) faqat ular uchun keladi, freym boshida `tur | uuid`. Bot nomi
# SCBotList'da (kirishda, 8-freym ichida), kamera (43) va PlayStatus (51) xabarlarida:
# `uuid | u8 uzunlik | UTF-8 nom`.

TYPE_CAMERA_INFO = 43
TYPE_PLAY_STATUS = 51
TYPE_BOT_EXTRACTION = 55
TYPE_BOT_DYNAMIC_PATCH = 17
BOT_NAME_FRAME_TYPES = frozenset({TYPE_INIT_GAMEPLAY, 15, 16, TYPE_CAMERA_INFO, TYPE_PLAY_STATUS})
_BOT_MOVE = 4
_BOT_MOVE_LEN = 54
_MAX_CELL_COORD = _MAX_CHUNK_COORD * CHUNK_SIZE
_MAX_BOT_NAME = 32
# bitta harfli "nom" uuid'dan keyingi tasodifiy bayt bo'lishi mumkin (Bot 3 'p' bo'lib qolgan edi)
_MIN_BOT_NAME = 3
_BOT_PATCH = bytes([TYPE_BOT_DYNAMIC_PATCH])
_MAX_PATCH_BOTS = 16
# SCBotListDynamicPatch yozuvi: uuid(16) | has_pos(0/1) | [i32 x | i32 y] | u8 m | f64 | f64 | f64 | u8 k | u32.
# m yoki k noldan farq qilsa yozuv uzunroq (tuzilishi noma'lum) — recovery scan bilan keyingi bot topiladi.
_PATCH_ENTRY = 55
_PATCH_TAIL_LEN = 30
_PATCH_MAX_SKIP = 512
_MAX_PATCH_FLOAT = 1e12
_MAX_QUEUE_LEN = 10_000_000


def _is_bot_move_at(frame: bytes, i: int) -> bool:
    if i < 0 or i + _BOT_MOVE_LEN > len(frame) or frame[i] != _BOT_MOVE or not _is_uuid4(frame, i + 2):
        return False
    x0, y0, a, b, x1, y1, c, d = struct.unpack_from('<8i', frame, i + 18)
    if not all(0 <= v < 16 for v in (a, b, c, d)):
        return False
    cx0, cy0 = x0 + a // 2, y0 + b // 2
    cx1, cy1 = x1 + c // 2, y1 + d // 2
    return (0 <= min(x0, y0, x1, y1) and max(cx0, cy0, cx1, cy1) < _MAX_CELL_COORD
            and abs(cx1 - cx0) <= 1 and abs(cy1 - cy0) <= 1 and (cx0, cy0) != (cx1, cy1))


def find_bot_moves(frame: bytes) -> list[tuple[str, int, int, int, int]]:
    """Freymdagi bot qadamlari (markaz hujayrada): [(bot_id, x0, y0, x1, y1)] — kelgan tartibda, takrorlarsiz."""
    out: list[tuple[str, int, int, int, int]] = []
    seen: set[tuple] = set()
    i = frame.find(_BOT_MOVE)
    while 0 <= i <= len(frame) - _BOT_MOVE_LEN:
        if _is_bot_move_at(frame, i):
            x0, y0, a, b, x1, y1, c, d = struct.unpack_from('<8i', frame, i + 18)
            cx0, cy0 = x0 + a // 2, y0 + b // 2
            cx1, cy1 = x1 + c // 2, y1 + d // 2
            key = (frame[i + 2:i + 18], cx0, cy0, cx1, cy1)
            if key not in seen:
                seen.add(key)
                out.append((str(uuid.UUID(bytes=bytes(key[0]))), cx0, cy0, cx1, cy1))
            i = frame.find(_BOT_MOVE, i + _BOT_MOVE_LEN)
            continue
        i = frame.find(_BOT_MOVE, i + 1)
    return out


def _valid_patch_floats(frame: bytes, off: int) -> bool:
    if off + 24 > len(frame):
        return False
    vals = struct.unpack_from('<3d', frame, off)
    return all(math.isfinite(v) and -_MAX_PATCH_FLOAT <= v <= _MAX_PATCH_FLOAT for v in vals)


def _parse_patch_entry(
    frame: bytes, p: int, known_bots: set[str] | frozenset[str] = frozenset(),
) -> tuple[str, tuple[int, int] | None, int] | None:
    if p + 17 > len(frame) or not _is_uuid4(frame, p):
        return None
    has_pos = frame[p + 16]
    if has_pos not in (0, 1):
        return None
    if p >= 2 and _is_bot_move_at(frame, p - 2):
        return None
    bot_id = str(uuid.UUID(bytes=bytes(frame[p:p + 16])))
    if has_pos == 1:
        if p + 25 > len(frame):
            return None
        x, y = struct.unpack_from('<ii', frame, p + 17)
        if not (0 <= x < _MAX_CELL_COORD and 0 <= y < _MAX_CELL_COORD):
            return None
        tail = p + 25
        if tail < len(frame) and frame[tail] == 0 and tail + 25 <= len(frame):
            if not _valid_patch_floats(frame, tail + 1):
                return None
        return bot_id, (x, y), tail
    tail = p + 17
    if bot_id not in known_bots:
        if tail + _PATCH_TAIL_LEN > len(frame) or frame[tail] != 0 or not _valid_patch_floats(frame, tail + 1):
            return None
    return bot_id, None, tail


def _parse_patch_tail(frame: bytes, tail: int) -> tuple[dict, int] | None:
    """SCBotListDynamicPatch yozuvining dumi: baza (ixtiyoriy), korpus/energiya/yuk, dastur (ixtiyoriy), navbat."""
    try:
        r = _Reader(frame, tail)
        has_base = _flag(r)
        base_id = None
        base_name = None
        if has_base:
            if not _is_uuid4(frame, r.p):
                return None
            base_id = r.uid()
            name_en = _name(r)
            name_ru = _name(r) if _flag(r) else None
            base_name = name_ru or name_en
        hull = r.f64()
        energy = r.f64()
        cargo_raw = r.f64()
        if not all(-_MAX_PATCH_FLOAT <= v <= _MAX_PATCH_FLOAT for v in (hull, energy, cargo_raw)):
            return None
        has_program = _flag(r)
        if has_program:
            if not _is_uuid4(frame, r.p):
                return None
            r.uid()
        r.need(4)
        queue_len = struct.unpack_from('<I', frame, r.p)[0]
        r.p += 4
        if queue_len > _MAX_QUEUE_LEN:
            return None
    except (ParseError, IndexError, struct.error):
        return None
    return {
        'base_id': base_id,
        'base_name': base_name,
        'hull': round(max(0.0, hull), 1),
        'energy': round(max(0.0, energy), 1),
        'cargo_kg': round(max(0.0, cargo_raw) / 100.0, 2),
        'has_program': bool(has_program),
        'queue_len': queue_len,
    }, r.p


_EMPTY_TAIL = {
    'base_id': None,
    'base_name': None,
    'hull': None,
    'energy': None,
    'cargo_kg': None,
    'has_program': None,
    'queue_len': None,
}


def _iter_patch_entries(
    frame: bytes, known_bots: set[str] | frozenset[str] = frozenset(),
) -> list[dict]:
    out: list[dict] = []
    i = frame.find(_BOT_PATCH)
    while i >= 0:
        if i + 19 <= len(frame) and 1 <= frame[i + 1] <= _MAX_PATCH_BOTS:
            n = frame[i + 1]
            p = i + 2
            first = _parse_patch_entry(frame, p, known_bots)
            if first is not None:
                end_p = p
                for idx in range(n):
                    parsed = first if idx == 0 else _parse_patch_entry(frame, p, known_bots)
                    if parsed is None:
                        break
                    bot_id, pos, tail = parsed
                    tail_res = _parse_patch_tail(frame, tail)
                    if tail_res is not None and (
                        idx + 1 >= n or _parse_patch_entry(frame, tail_res[1], known_bots) is not None
                    ):
                        telemetry, next_p = tail_res
                        out.append({'bot_id': bot_id, 'pos': pos, **telemetry})
                        end_p = next_p
                        if idx + 1 >= n:
                            break
                        p = next_p
                        continue
                    out.append({'bot_id': bot_id, 'pos': pos, **_EMPTY_TAIL})
                    end_p = tail
                    if idx + 1 >= n:
                        break
                    nxt = tail + _PATCH_TAIL_LEN
                    if (tail + _PATCH_TAIL_LEN <= len(frame) and frame[tail] == 0
                            and frame[tail + 25] == 0 and _parse_patch_entry(frame, nxt, known_bots) is not None):
                        p = nxt
                    else:
                        scan_start = nxt if pos is not None else tail
                        limit = min(len(frame) - 17, nxt + _PATCH_MAX_SKIP)
                        found = None
                        for q in range(scan_start, limit + 1):
                            if _parse_patch_entry(frame, q, known_bots) is not None:
                                found = q
                                break
                        if found is None:
                            break
                        p = found
                i = frame.find(_BOT_PATCH, max(i + 1, end_p))
                continue
        i = frame.find(_BOT_PATCH, i + 1)
    return out


def find_bot_states(
    frame: bytes, known_bots: set[str] | frozenset[str] = frozenset(),
) -> list[dict]:
    """SCBotListDynamicPatch yozuvlari: joyi, bazasi, korpus, energiya, yuk (kg), dastur va navbat."""
    return _iter_patch_entries(frame, known_bots)


def find_bot_positions(
    frame: bytes, known_bots: set[str] | frozenset[str] = frozenset(),
) -> list[tuple[str, int, int]]:
    """O'z botlarining joyi: [(bot_id, x, y)] — bot ro'yxati patch'idan (SCBotListDynamicPatch).

    `11 | u8 n | n × yozuv` (ko'pincha 75-turdagi to'plam freym ichida). Server buni har bir bot uchun
    ~1 soniyada yuboradi va bot kamera ko'rmaydigan joyda bo'lsa ham keladi — qadamlar (`find_bot_moves`)
    faqat ko'rinayotgan chunk'lar uchun keladi.
    """
    return [(s['bot_id'], s['pos'][0], s['pos'][1]) for s in _iter_patch_entries(frame, known_bots)
            if s['pos'] is not None]


def _parse_init_bot_entry(frame: bytes, p: int) -> tuple[dict, int] | None:
    """Kirishdagi bot ro'yxati yozuvi: `uuid | u8 | i32 x | i32 y | dum` — joy bayroq 0 bo'lsa ham bor."""
    if p + 25 > len(frame) or not _is_uuid4(frame, p) or frame[p + 16] not in (0, 1):
        return None
    x, y = struct.unpack_from('<ii', frame, p + 17)
    if not (0 <= x < _MAX_CELL_COORD and 0 <= y < _MAX_CELL_COORD):
        return None
    tail = _parse_patch_tail(frame, p + 25)
    if tail is None:
        return None
    telemetry, end = tail
    return {'bot_id': str(uuid.UUID(bytes=bytes(frame[p:p + 16]))), 'pos': (x, y), **telemetry}, end


def find_init_bot_states(frame: bytes, own_bots: set[str] | frozenset[str] | dict) -> list[dict]:
    """O'yinga kirishdagi (SCInitGameplay, 8) bot ro'yxati: `u8 n | n × yozuv` — `find_bot_states` bilan bir xil.

    Bot ro'yxati patch'i o'yin oynasi faol bo'lganda keladi; o'yin yig'ilgan yoki bot turib qolgan
    bo'lsa, u haqida soatlab hech narsa kelmasligi mumkin. Kirishda esa server barcha botlarni joyi,
    energiyasi va yuki bilan bir marta yuboradi. Patch'dan farqi: yozuvdagi bayroq 0 bo'lsa ham joy
    (`x`, `y`) yoziladi. Ro'yxat to'liq o'qilsagina olinadi va faqat ma'lum o'z botlari qaytadi —
    freymdagi boshqa ro'yxatlar (masalan, qazish tarixi) bilan adashmaslik uchun.
    """
    if not frame or frame[0] != TYPE_INIT_GAMEPLAY or not own_bots:
        return []
    out: dict[str, dict] = {}
    for bot_id in own_bots:
        key = uuid.UUID(bot_id).bytes
        i = frame.find(key, 1)
        while i >= 1:
            n = frame[i - 1]
            if 1 <= n <= _MAX_PATCH_BOTS:
                entries: list[dict] = []
                p = i
                for _ in range(n):
                    parsed = _parse_init_bot_entry(frame, p)
                    if parsed is None:
                        break
                    entries.append(parsed[0])
                    p = parsed[1]
                if len(entries) == n:
                    for e in entries:
                        if e['bot_id'] in own_bots:
                            out.setdefault(e['bot_id'], e)
            i = frame.find(key, i + 1)
    return list(out.values())


def own_bot_ids(frame: bytes, known_bots: set[str] | frozenset[str] = frozenset()) -> set[str]:
    """O'yinchining o'z botlari id'lari.

    Belgilar: freym SCBotInventory / SCBotExtractionInfo bilan boshlanadi (`36|uuid`, `37|uuid`) yoki
    bot ro'yxati patch'ida joyi bor (`find_bot_positions`). Bot ro'yxati faqat o'z botlarini o'z ichiga
    oladi — begona botlar bu ikki joyda uchramaydi (yozuvlarda tekshirilgan).
    """
    out = {s['bot_id'] for s in _iter_patch_entries(frame, known_bots)}
    if len(frame) > 17 and frame[0] in (TYPE_BOT_INVENTORY, TYPE_BOT_EXTRACTION) and _is_uuid4(frame, 1):
        out.add(str(uuid.UUID(bytes=bytes(frame[1:17]))))
    return out


def parse_bot_inventory(b: bytes, start: int = 0) -> tuple[dict, int]:
    """`b[start]` dagi SCBotInventory (54) ni o'qiydi (modul izohiga qarang).

    Qaytaradi: ({bot_id: str, patch: bool, items: {ItemCode: kg yoki dona}}, tugagan offset).
    """
    r = _Reader(b, start)
    if r.u8() != TYPE_BOT_INVENTORY:
        raise ParseError('tur 54 emas')
    if not _is_uuid4(b, r.p):
        raise ParseError('bot id UUID v4 emas')
    bot_id = r.uid()
    kind = r.u8()
    if kind == INV_FULL:
        items = _full_values(r)
    elif kind == INV_PARTIAL:
        items = _partial_values(r)
    else:
        raise ParseError('InventoryValues turi noma\'lum')
    return {'bot_id': bot_id, 'patch': kind == INV_PARTIAL, 'items': items}, r.p


def find_bot_inventories(frame: bytes, known_bot_ids: set[str] | frozenset[str] = frozenset()) -> list[dict]:
    """Freymdagi SCBotInventory (54) xabarlarini topadi (to'liq holat yoki ma'lum bot uchun patch)."""
    found = []
    marker = bytes([TYPE_BOT_INVENTORY])
    end = -1
    i = frame.find(marker)
    while i != -1:
        if i >= end and _is_uuid4(frame, i + 1):
            try:
                inv, end_i = parse_bot_inventory(frame, i)
            except (ParseError, IndexError, struct.error):
                inv = None
            if inv and (not inv['patch'] or inv['bot_id'] in known_bot_ids):
                found.append(inv)
                end = end_i
        i = frame.find(marker, i + 1)
    return found


# --- botning qazishi (SCBotExtractionInfo, 55) ------------------------------------------
#
# O'yindagi «Добыча [06:18]» paneli shu xabardan: qazish boshlangandan beri olingan minerallar.
# Metadata'dagi maydonlar (o'yin 5.23.0): botId, gathered, missed, lastGather, elapsedSec.
#   37 | uuid bot | gathered | missed | lastGather | f64 elapsedSec
# gathered / missed / lastGather — InventoryValuesPartial.values bilan bir xil tur:
#   u8 soni + har biri u8 item_id, f64 miqdor (1/100 kg yoki dona); soni 0 bo'lishi mumkin.
# gathered — seans boshidan beri jami, lastGather — oxirgi qazish qadamida (o'yinda "[+0.12]"),
# missed — olinmay qolgani (trum to'lgan va h.k.). Xabar har qadamda (~0,4 s) keladi, faqat o'z
# botlari uchun, kamera ko'rmayotgan bot uchun ham (2026-12-12…15 yozuvlarida tasdiqlangan).
# Ko'pincha freym ichida SCBotInventory (54) patch'idan keyin turadi.

_MAX_EXTRACTION_SEC = 1e8


def _extraction_values(r: _Reader) -> dict[str, float]:
    n = r.u8()
    if n > len(ITEMS):
        raise ParseError('itemlar soni g\'alati')
    items: dict[str, float] = {}
    for _ in range(n):
        iid = r.u8()
        if iid >= len(ITEMS) or ITEMS[iid] in items:
            raise ParseError('noma\'lum yoki takroriy item')
        items[ITEMS[iid]] = game_amount(iid, _amount(r))
    return items


def parse_bot_extraction(b: bytes, start: int = 0) -> tuple[dict, int]:
    """`b[start]` dagi SCBotExtractionInfo (55).

    Qaytaradi: ({bot_id, gathered, missed, last: {ItemCode: kg yoki dona}, elapsed: s}, tugagan offset).
    """
    r = _Reader(b, start)
    if r.u8() != TYPE_BOT_EXTRACTION:
        raise ParseError('tur 55 emas')
    if not _is_uuid4(b, r.p):
        raise ParseError('bot id UUID v4 emas')
    bot_id = r.uid()
    gathered = _extraction_values(r)
    missed = _extraction_values(r)
    last = _extraction_values(r)
    elapsed = r.f64()
    if not 0.0 <= elapsed <= _MAX_EXTRACTION_SEC:
        raise ParseError('qazish vaqti g\'alati')
    return {'bot_id': bot_id, 'gathered': gathered, 'missed': missed, 'last': last,
            'elapsed': round(elapsed, 1)}, r.p


def find_bot_extractions(frame: bytes, known_bot_ids: set[str] | frozenset[str] = frozenset()) -> list[dict]:
    """Freymdagi SCBotExtractionInfo (55): ma'lum botlar uchun yoki freym boshida turgani."""
    found = []
    marker = bytes([TYPE_BOT_EXTRACTION])
    end = -1
    i = frame.find(marker)
    while i != -1:
        if i >= end and _is_uuid4(frame, i + 1):
            try:
                ext, end_i = parse_bot_extraction(frame, i)
            except (ParseError, IndexError, struct.error):
                ext = None
            if ext and (i == 0 or ext['bot_id'] in known_bot_ids):
                found.append(ext)
                end = end_i
        i = frame.find(marker, i + 1)
    return found


def find_bot_names(frame: bytes, bot_ids) -> dict[str, str]:
    """Ma'lum botlar nomlari: `uuid | u8 uzunlik | nom`. Bir necha xil bo'lsa — eng ko'p uchragani."""
    out: dict[str, str] = {}
    for bot_id in bot_ids:
        key = uuid.UUID(bot_id).bytes
        counts: dict[str, int] = {}
        i = frame.find(key)
        while i >= 0:
            j = i + 16
            if j < len(frame) and _MIN_BOT_NAME <= frame[j] <= _MAX_BOT_NAME:
                raw = bytes(frame[j + 1:j + 1 + frame[j]])
                try:
                    name = raw.decode('utf-8')
                except UnicodeDecodeError:
                    name = ''
                if len(raw) == frame[j] and name and name.isprintable() and name.strip() == name:
                    counts[name] = counts.get(name, 0) + 1
            i = frame.find(key, i + 1)
        if counts:
            out[bot_id] = max(counts, key=counts.get)
    return out

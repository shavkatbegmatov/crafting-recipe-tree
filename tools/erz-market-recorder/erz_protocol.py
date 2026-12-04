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

TYPE_MARKET_BEST_ORDERS = 71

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

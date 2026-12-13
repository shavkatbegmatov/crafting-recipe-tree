/**
 * Savdo yo'llari: bir habda sotib olib boshqasida sotish (arbitraj) va ombordagi mollarni
 * qayerda sotish foydaliroq ekani.
 *
 * Hisob bitta eng yaxshi narx bilan emas, order kitobini yurib chiqib qilinadi: arzon
 * sotuvchilardan (ask, o'sish tartibida) olinadi va qimmat xaridorlarga (bid, kamayish
 * tartibida) beriladi — toki sotib olish narxi sotish narxidan past ekan. Shuning uchun
 * miqdor va foyda buyurtmalar hajmi bilan cheklangan. Miqdor va narx bir birlikda:
 * kg itemda kg va ₣/kg, dona itemda dona va ₣/dona.
 */

import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { normCode } from './craftProfit'

/** Bitta habning oxirgi snapshoti. */
export interface HubBook {
  id: string
  name: string | null
  capturedAt: string | null
  items: MarketItemPrice[]
}

export interface BookMatch {
  qty: number
  /** Sotib olishga ketadigan pul */
  cost: number
  /** Sotishdan tushadigan pul */
  revenue: number
  /** Sotib olingan narxlar: eng arzonidan eng qimmatigacha */
  buyFrom: number
  buyTo: number
  /** Sotilgan narxlar: eng qimmatidan eng arzonigacha */
  sellFrom: number
  sellTo: number
  buyOrders: number
  sellOrders: number
}

export interface TradeRoute {
  code: string
  /** Sotib olinadigan habdagi item: nom, rasm, birlik */
  item: MarketItemPrice
  from: string
  to: string
  /** Sotish habidagi kod — u yerda boshqacha yozilgan bo'lishi mumkin ("Carbon Mass") */
  toCode: string
  qty: number
  cost: number
  revenue: number
  profit: number
  /** Foyda sarflangan pulga nisbatan, % */
  roi: number
  /** 1 birlikka foyda — yuk sig'imi cheklangan bo'lsa shu muhim */
  perUnit: number
  match: BookMatch
  /** Ikki habning snapshotlaridan eskisi */
  oldestAt: string | null
}

export interface Sale {
  qty: number
  revenue: number
  /** Eng past sotilgan narx (oxirgi tegilgan buyurtma) */
  lowest: number
  orders: number
}

export interface SaleOption {
  hub: string
  sale: Sale
  /** Shu habdagi tushum minus xuddi shu miqdorni joyida sotish tushumi; joyida market bo'lmasa null */
  gain: number | null
  capturedAt: string | null
}

export interface StorageSale {
  baseId: string
  baseName: string | null
  item: GameStorageItem
  /**
   * Hablar, eng foydalisi birinchi: joyida market bo'lsa — joyida sotishdan ortig'i (gain)
   * bo'yicha, bo'lmasa — tushum bo'yicha.
   */
  options: SaleOption[]
  /** Ombor turgan bazaning o'zida sotish — eng yaxshi variant miqdori uchun; u yerda market bo'lmasa null */
  local: Sale | null
  /** Eng yaxshi variantning gain'i */
  gain: number | null
}

/** Snapshot shundan eski bo'lsa ogohlantiriladi: NPC buyurtmalari o'zgarib turadi. */
export const STALE_HOURS = 6

const EPS = 1e-9

const amountOf = (o: MarketOrder) => o.amountKg ?? 0
const usable = (o: MarketOrder) => amountOf(o) > 0 && Number.isFinite(o.price) && o.price > 0

/** Hajmi noma'lum (skrinshotdan olingan) yoki nol buyurtmalar hisobga kirmaydi. */
const sortedAsks = (asks: MarketOrder[]) => asks.filter(usable).sort((x, y) => x.price - y.price)
const sortedBids = (bids: MarketOrder[]) => bids.filter(usable).sort((x, y) => y.price - x.price)

/** Arzon sotuvchilardan olib qimmat xaridorlarga sotish; foyda bo'lmasa null. */
export function matchBooks(asks: MarketOrder[], bids: MarketOrder[]): BookMatch | null {
  const a = sortedAsks(asks)
  const b = sortedBids(bids)
  let i = 0
  let j = 0
  let remA = a.length > 0 ? amountOf(a[0]) : 0
  let remB = b.length > 0 ? amountOf(b[0]) : 0
  let qty = 0
  let cost = 0
  let revenue = 0
  let lastA = -1
  let lastB = -1
  while (i < a.length && j < b.length && a[i].price < b[j].price) {
    const q = Math.min(remA, remB)
    qty += q
    cost += q * a[i].price
    revenue += q * b[j].price
    lastA = i
    lastB = j
    remA -= q
    remB -= q
    if (remA <= EPS) {
      i++
      remA = i < a.length ? amountOf(a[i]) : 0
    }
    if (remB <= EPS) {
      j++
      remB = j < b.length ? amountOf(b[j]) : 0
    }
  }
  if (qty <= EPS) return null
  return {
    qty,
    cost,
    revenue,
    buyFrom: a[0].price,
    buyTo: a[lastA].price,
    sellFrom: b[0].price,
    sellTo: b[lastB].price,
    buyOrders: lastA + 1,
    sellOrders: lastB + 1,
  }
}

/** Arbitraj bo'lagi: shu miqdor bitta narxda olinadi va bitta narxda sotiladi. */
export interface MatchSegment {
  qty: number
  buy: number
  sell: number
  /** Omboringizdan olingan ({@link stockSupply}): sotib olinmaydi, `buy` — joyida sotish narxi */
  own: boolean
}

/** Taklif bo'lagi: shu miqdorni shu narxda olish mumkin. */
export interface SupplyLot {
  qty: number
  price: number
  own?: boolean
}

/**
 * {@link matchBooks} bilan bir xil yurish, lekin har bo'lak alohida: arzon sotuvchidan qimmat
 * xaridorga, toki olish narxi sotishdan past ekan. Bo'laklar foydasi (sell − buy) kamayib boradi.
 */
export function matchSegments(asks: MarketOrder[], bids: MarketOrder[]): MatchSegment[] {
  return matchSupply(sortedAsks(asks).map((o) => ({ qty: amountOf(o), price: o.price })), bids)
}

/** {@link matchSegments} ixtiyoriy taklif bilan; `supply` narxi o'sib boradigan tartibda. */
export function matchSupply(supply: readonly SupplyLot[], bids: MarketOrder[]): MatchSegment[] {
  const a = supply.filter((l) => l.qty > EPS && Number.isFinite(l.price) && l.price >= 0)
  const b = sortedBids(bids)
  const out: MatchSegment[] = []
  let i = 0
  let j = 0
  let remA = a.length > 0 ? a[0].qty : 0
  let remB = b.length > 0 ? amountOf(b[0]) : 0
  while (i < a.length && j < b.length && a[i].price < b[j].price) {
    const q = Math.min(remA, remB)
    if (q > EPS) out.push({ qty: q, buy: a[i].price, sell: b[j].price, own: a[i].own === true })
    remA -= q
    remB -= q
    if (remA <= EPS) {
      i++
      remA = i < a.length ? a[i].qty : 0
    }
    if (remB <= EPS) {
      j++
      remB = j < b.length ? amountOf(b[j]) : 0
    }
  }
  return out
}

/**
 * Ombordagi `amount` ni olib ketish "narxi" — uni joyida sotishdan voz kechiladi. Joyida sotilsa
 * avval qimmat xaridorlarga ketadi, shuning uchun olib ketilgan qism eng arzon sotiladigan qism
 * o'rnini oladi: avval joydagi xaridorlarga sig'magan qism (0 ga), keyin joydagi narxlar pastidan
 * yuqoriga. Natija narxi o'sib boradi, {@link matchSupply} ga beriladi.
 */
export function stockSupply(amount: number, localBids: MarketOrder[]): SupplyLot[] {
  const sold: SupplyLot[] = []
  let left = amount
  for (const o of sortedBids(localBids)) {
    if (left <= EPS) break
    const q = Math.min(left, amountOf(o))
    sold.push({ qty: q, price: o.price, own: true })
    left -= q
  }
  const unsold: SupplyLot[] = left > EPS ? [{ qty: left, price: 0, own: true }] : []
  return [...unsold, ...sold.reverse()]
}

/** `amount` miqdorni xaridorlarga sotish (qimmatidan boshlab); xaridor bo'lmasa null. */
export function sellInto(bids: MarketOrder[], amount: number): Sale | null {
  let left = amount
  let qty = 0
  let revenue = 0
  let lowest = 0
  let orders = 0
  for (const o of sortedBids(bids)) {
    if (left <= EPS) break
    const q = Math.min(left, amountOf(o))
    qty += q
    revenue += q * o.price
    lowest = o.price
    orders++
    left -= q
  }
  return qty > EPS ? { qty, revenue, lowest, orders } : null
}

export interface Purchase {
  /** Olingan miqdor — sotuvchilar yetmasa so'ralganidan kam */
  qty: number
  cost: number
  /** Eng qimmat tegilgan narx (oxirgi buyurtma) */
  highest: number
  orders: number
  /** So'ralgan miqdor to'liq olindimi */
  complete: boolean
}

/** `amount` miqdorni sotuvchilardan olish (arzonidan boshlab); sotuvchi bo'lmasa null. */
export function buyFrom(asks: MarketOrder[], amount: number): Purchase | null {
  let left = amount
  let qty = 0
  let cost = 0
  let highest = 0
  let orders = 0
  for (const o of sortedAsks(asks)) {
    if (left <= EPS) break
    const q = Math.min(left, amountOf(o))
    qty += q
    cost += q * o.price
    highest = o.price
    orders++
    left -= q
  }
  return qty > EPS ? { qty, cost, highest, orders, complete: left <= EPS } : null
}

function older(a: string | null, b: string | null): string | null {
  if (!a) return b
  if (!b) return a
  return Date.parse(a) <= Date.parse(b) ? a : b
}

const indexOf = (hub: HubBook) => new Map(hub.items.map((m) => [normCode(m.code), m]))

/** Habdagi itemlar saytdagi item id bo'yicha (o'yin kodi saytga mos kelmaganlari kirmaydi). */
export function itemIndex(hub: HubBook): Map<number, MarketItemPrice> {
  const m = new Map<number, MarketItemPrice>()
  for (const it of hub.items) if (it.itemId != null && !m.has(it.itemId)) m.set(it.itemId, it)
  return m
}

/**
 * Barcha foydali yo'llar: har item va har (sotib olish habi → sotish habi) juftligi uchun.
 * Bir item bir necha yo'lda bir xil sotuvchilarni ishlatadi — yo'llar foydasini qo'shib bo'lmaydi.
 */
export function tradeRoutes(hubs: HubBook[]): TradeRoute[] {
  const indexes = hubs.map(indexOf)
  const out: TradeRoute[] = []
  hubs.forEach((from, fi) => {
    for (const m of from.items) {
      if (m.asks.length === 0) continue
      const key = normCode(m.code)
      hubs.forEach((to, ti) => {
        if (ti === fi) return
        const n = indexes[ti].get(key)
        if (!n || n.bids.length === 0) return
        const match = matchBooks(m.asks, n.bids)
        if (!match) return
        const profit = match.revenue - match.cost
        out.push({
          code: m.code,
          item: m,
          from: from.id,
          to: to.id,
          toCode: n.code,
          qty: match.qty,
          cost: match.cost,
          revenue: match.revenue,
          profit,
          roi: (profit / match.cost) * 100,
          perUnit: profit / match.qty,
          match,
          oldestAt: older(from.capturedAt, to.capturedAt),
        })
      })
    }
  })
  return out.sort((x, y) => y.profit - x.profit)
}

/**
 * Ombordagi har item uchun: qaysi habda qancha sotiladi va joyida sotishdan qancha ortiq.
 * Tranzitdagi NPC xaridorlar odatda qimmat, lekin oz oladi — shuning uchun hablar tushum bilan
 * emas, xuddi shu miqdorni joyida sotishga nisbatan ortig'i bilan solishtiriladi (qolgani
 * joyida sotilaveradi).
 */
export function storageSales(storages: GameStorage[], hubs: HubBook[]): StorageSale[] {
  const indexes = new Map(hubs.map((h) => [h.id, indexOf(h)]))
  const out: StorageSale[] = []
  for (const s of storages) {
    const localIndex = indexes.get(s.baseId)
    for (const it of s.items) {
      if (it.amountKg <= 0) continue
      const key = normCode(it.code)
      const localBids = localIndex?.get(key)?.bids ?? []
      const localSale = (qty: number) => sellInto(localBids, qty)
      const options: SaleOption[] = []
      for (const h of hubs) {
        const m = indexes.get(h.id)!.get(key)
        const sale = m ? sellInto(m.bids, it.amountKg) : null
        if (!sale) continue
        const gain = localIndex ? sale.revenue - (localSale(sale.qty)?.revenue ?? 0) : null
        options.push({ hub: h.id, sale, gain, capturedAt: h.capturedAt })
      }
      if (options.length === 0) continue
      options.sort((x, y) => (y.gain ?? y.sale.revenue) - (x.gain ?? x.sale.revenue))
      const best = options[0]
      out.push({
        baseId: s.baseId,
        baseName: s.baseName,
        item: it,
        options,
        local: localIndex ? localSale(best.sale.qty) : null,
        gain: best.gain,
      })
    }
  }
  return out
}

/** Snapshot `STALE_HOURS` dan eski (yoki vaqti noma'lum). */
export function isStale(iso: string | null, now = Date.now()): boolean {
  return !iso || now - Date.parse(iso) > STALE_HOURS * 3600_000
}

/** Hab nomi; nomsiz bazalar id oxiri bilan ajratiladi (boshi ko'pincha bir xil). */
export function hubLabel(hub: { id: string; name: string | null } | undefined): string {
  if (!hub) return '—'
  return hub.name || `#${hub.id.slice(-6)}`
}

/** Tartiblash: qiymati yo'qlar har doim oxirida. */
export function sortByKey<T>(rows: T[], get: (r: T) => number | null, desc: boolean): T[] {
  return [...rows].sort((a, b) => {
    const x = get(a)
    const y = get(b)
    if (x == null && y == null) return 0
    if (x == null) return 1
    if (y == null) return -1
    return desc ? y - x : x - y
  })
}

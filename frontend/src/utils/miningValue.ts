import type { MarketItemPrice, MarketOrder } from '../api/market'
import type { CraftItem } from '../api/types'
import { normCode } from './craftProfit'
import { amountAtBest } from './itemMarket'
import { ALL_ORES } from './mapDepositInfo'
import { SATELLITES, miningSites, type Satellite } from './mapSatellites'
import { sellInto, type HubBook, type Sale } from './trade'

/**
 * Qazib olinadigan barcha minerallar (o'yin kodlari), takrorsiz: avval yo'ldoshlar tartibida, keyin o'yin
 * yo'ldosh ro'yxatida ko'rsatmaydigan, lekin kon bloklaridan chiqadiganlari (Rhodium, Cobaltite).
 */
export const MINERALS: readonly string[] = [...new Set([
  ...SATELLITES.flatMap((s) => [...s.minerals, ...s.rare]),
  ...ALL_ORES.filter((c) => c !== 'WasteRock'),
])]

export interface MineralQuote {
  hubId: string
  capturedAt: string | null
  /** ₣/kg */
  price: number
  /** Shu narxdagi buyurtmalar hajmi, kg; noma'lum bo'lsa null */
  amount: number | null
}

export interface MineralValue {
  code: string
  /** Saytdagi item (o'yin kodi bo'yicha); katalogda bo'lmasa null */
  item: CraftItem | null
  sites: { satellite: Satellite; rare: boolean }[]
  /** Eng qimmat xaridor — darhol sotish narxi */
  bestBid: MineralQuote | null
  /** Eng arzon sotuvchi — qazimasdan sotib olish narxi */
  bestAsk: MineralQuote | null
  /** Berilgan miqdorni bitta habda darhol sotish (qimmat xaridorlardan boshlab) — eng ko'p tushadigan hab */
  sale: { hubId: string; capturedAt: string | null; sale: Sale } | null
}

/** `kg` miqdorni darhol sotish tushumi, ₣ (eng ko'p tushadigan bitta habda); xaridor bo'lmasa `null`. */
export type SaleRevenue = (code: string, kg: number) => number | null

/** Hamma hablardagi xarid buyurtmalari bo'yicha {@link SaleRevenue}: buyurtma hajmidan ortig'i sotilmaydi. */
export function saleRevenue(hubs: readonly HubBook[]): SaleRevenue {
  const books = new Map<string, MarketOrder[][]>()
  for (const h of hubs) {
    for (const m of h.items) {
      if (!m.bids.length) continue
      const key = normCode(m.code)
      const list = books.get(key)
      if (list) list.push(m.bids)
      else books.set(key, [m.bids])
    }
  }
  return (code, kg) => {
    let best: number | null = null
    for (const bids of books.get(normCode(code)) ?? []) {
      const s = sellInto(bids, kg)
      if (s && (best == null || s.revenue > best)) best = s.revenue
    }
    return best
  }
}

/** Qazish qiymati shuncha kg yuk yig'ib, birdan sotilgandagi tushumdan hisoblanadi. */
export const TRIP_KG = 1000

/**
 * Bir qazish (yoki bir soatlik qazish) o'rtacha qancha tushiradi, ₣. `yields` — shu birlikda chiqadigan
 * minerallar, kg. Bozordagi eng yuqori narx ko'pincha bir necha yuz grammga amal qiladi (Борат — 2 279 ₣,
 * lekin 0,15 kg), shuning uchun u emas: shu nisbatda {@link TRIP_KG} aralash yuk yig'ilib, har mineral o'z
 * ulushicha xaridorlarga sotiladi. Hech biriga xaridor bo'lmasa — `null`.
 */
export function tripValue(yields: readonly { code: string; kg: number }[], sale: SaleRevenue): number | null {
  const perUnit = yields.reduce((s, y) => s + y.kg, 0)
  if (!(perUnit > 0)) return null
  const units = TRIP_KG / perUnit
  let sum = 0
  let known = false
  for (const y of yields) {
    const revenue = sale(y.code, y.kg * units)
    if (revenue == null) continue
    sum += revenue
    known = true
  }
  return known ? sum / units : null
}

const positive = (v: number | null): v is number => v != null && Number.isFinite(v) && v > 0

/**
 * Har mineral bozorda qancha turadi: eng yaxshi sotish va sotib olish narxi hamda `amount` kg ni
 * darhol sotsa qancha tushadi. Tranzitdagi NPC xaridorlar odatda qimmat, lekin oz oladi — shuning
 * uchun eng yaxshi narxning o'zi emas, ma'lum miqdorni sotish tushumi solishtiriladi.
 * Market itemi saytdagi itemga backend bog'lagan `itemId` bo'yicha, bo'lmasa kod bo'yicha topiladi.
 */
export function mineralValues(items: readonly CraftItem[], hubs: readonly HubBook[], amount: number): MineralValue[] {
  return MINERALS.map((code) => {
    const key = normCode(code)
    const item = items.find((it) => it.gameCode && normCode(it.gameCode) === key) ?? null
    const matches = (m: MarketItemPrice) => (item != null && m.itemId === item.id) || normCode(m.code) === key

    let bestBid: MineralQuote | null = null
    let bestAsk: MineralQuote | null = null
    let sale: MineralValue['sale'] = null
    for (const h of hubs) {
      const m = h.items.find(matches)
      if (!m) continue
      if (positive(m.bestBid) && (!bestBid || m.bestBid > bestBid.price)) {
        bestBid = { hubId: h.id, capturedAt: h.capturedAt, price: m.bestBid, amount: amountAtBest(m.bids, m.bestBid) }
      }
      if (positive(m.bestAsk) && (!bestAsk || m.bestAsk < bestAsk.price)) {
        bestAsk = { hubId: h.id, capturedAt: h.capturedAt, price: m.bestAsk, amount: amountAtBest(m.asks, m.bestAsk) }
      }
      const s = sellInto(m.bids, amount)
      if (s && (!sale || s.revenue > sale.sale.revenue)) sale = { hubId: h.id, capturedAt: h.capturedAt, sale: s }
    }
    return { code, item, sites: miningSites(code), bestBid, bestAsk, sale }
  })
}

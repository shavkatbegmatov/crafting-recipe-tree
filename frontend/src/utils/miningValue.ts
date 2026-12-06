import type { MarketItemPrice } from '../api/market'
import type { CraftItem } from '../api/types'
import { normCode } from './craftProfit'
import { amountAtBest } from './itemMarket'
import { SATELLITES, miningSites, type Satellite } from './mapSatellites'
import { sellInto, type HubBook, type Sale } from './trade'

/** Yo'ldoshlarda uchraydigan barcha minerallar (o'yin kodlari) — yo'ldoshlar tartibida, takrorsiz. */
export const MINERALS: readonly string[] = [...new Set(SATELLITES.flatMap((s) => [...s.minerals, ...s.rare]))]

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

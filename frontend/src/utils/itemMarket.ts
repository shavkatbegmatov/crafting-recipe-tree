/**
 * Bitta saytdagi itemning barcha hablardagi narxi: qayerda darhol qimmatroq sotiladi, qayerda
 * arzonroq sotib olinadi va hablar orasida foydali savdo yo'li bormi.
 *
 * Market itemi saytdagi itemga backend'da bog'lanadi (o'yin kodi, inglizcha nom yoki kalit
 * bo'yicha) — `itemId` to'ldirilgan bo'ladi. Bir habda kod boshqacha yozilgan bo'lishi mumkin
 * ("Carbon Mass"), shuning uchun kod bo'yicha emas, `itemId` bo'yicha qidiriladi.
 */

import type { MarketItemPrice, MarketOrder } from '../api/market'
import { tradeRoutes, type HubBook, type TradeRoute } from './trade'

export interface HubQuote {
  hubId: string
  hubName: string | null
  capturedAt: string | null
  price: MarketItemPrice
}

export interface ItemMarket {
  /** Item bor hablar — hablar tartibida */
  quotes: HubQuote[]
  /** Eng qimmat xaridor (darhol sotish); hech qayerda xaridor bo'lmasa null */
  bestBid: HubQuote | null
  /** Eng arzon sotuvchi (darhol sotib olish); hech qayerda sotuvchi bo'lmasa null */
  bestAsk: HubQuote | null
  /** Eng foydali arbitraj (buyurtmalar hajmi bilan); foydali yo'l bo'lmasa null */
  route: TradeRoute | null
}

const positive = (v: number | null): v is number => v != null && Number.isFinite(v) && v > 0

export function itemMarket(hubs: HubBook[], itemId: number): ItemMarket {
  const quotes: HubQuote[] = []
  const own: HubBook[] = []
  for (const h of hubs) {
    const items = h.items.filter((m) => m.itemId === itemId)
    own.push({ ...h, items })
    // Bir habda bir item bir marta keladi; ehtiyot uchun birinchisi
    if (items.length > 0) {
      quotes.push({ hubId: h.id, hubName: h.name, capturedAt: h.capturedAt, price: items[0] })
    }
  }

  let bestBid: HubQuote | null = null
  let bestAsk: HubQuote | null = null
  for (const q of quotes) {
    const { bestBid: bid, bestAsk: ask } = q.price
    if (positive(bid) && (bestBid == null || bid > bestBid.price.bestBid!)) bestBid = q
    if (positive(ask) && (bestAsk == null || ask < bestAsk.price.bestAsk!)) bestAsk = q
  }

  const route = quotes.length > 1 ? tradeRoutes(own)[0] ?? null : null
  return { quotes, bestBid, bestAsk, route }
}

/**
 * Eng yaxshi narxdagi buyurtmalar hajmi — darhol shu narxda qancha sotsa (sotib olsa) bo'ladi.
 * `bidVolumeKg`/`askVolumeKg` esa tomondagi barcha buyurtmalar yig'indisi. Hajmi noma'lum
 * (skrinshotdan olingan) bo'lsa null.
 */
export function amountAtBest(orders: MarketOrder[], best: number | null): number | null {
  if (best == null) return null
  let sum = 0
  let known = false
  for (const o of orders) {
    if (o.amountKg == null || Math.abs(o.price - best) > 1e-9) continue
    sum += o.amountKg
    known = true
  }
  return known ? sum : null
}

/**
 * Sutkalik narx o'zgarishlari barcha hablar bo'yicha: qayerda xaridorlar ko'proq to'lay boshladi
 * (bid o'sdi — sotish vaqti), qayerda sotuvchilar arzonlatdi (ask tushdi — sotib olish vaqti).
 * Taqqoslash backend bergan ~24 soat oldingi narx bilan (tarix qisqa bo'lsa — birinchi yozuv).
 */

import type { MarketItemPrice } from '../api/market'
import type { HubBook } from './trade'

export type MoveSide = 'bid' | 'ask'

export interface PriceMove {
  hubId: string
  capturedAt: string | null
  item: MarketItemPrice
  side: MoveSide
  prev: number
  cur: number
  /** O'zgarish, % */
  pct: number
}

const positive = (v: number | null): v is number => v != null && Number.isFinite(v) && v > 0

/**
 * Kamida `minPct` foizga o'zgargan narxlar — o'zgarish kattaligi bo'yicha (eng kattasi birinchi).
 * Har hab va item uchun ikki tomon alohida: xaridorlar (bid) va sotuvchilar (ask).
 */
export function priceMoves(hubs: readonly HubBook[], minPct = 1): PriceMove[] {
  const out: PriceMove[] = []
  for (const h of hubs) {
    for (const item of h.items) {
      const sides: [MoveSide, number | null, number | null][] = [
        ['bid', item.bestBid, item.prevBid],
        ['ask', item.bestAsk, item.prevAsk],
      ]
      for (const [side, cur, prev] of sides) {
        if (!positive(cur) || !positive(prev)) continue
        const pct = ((cur - prev) / prev) * 100
        if (Math.abs(pct) < minPct) continue
        out.push({ hubId: h.id, capturedAt: h.capturedAt, item, side, prev, cur, pct })
      }
    }
  }
  return out.sort(
    (a, b) => Math.abs(b.pct) - Math.abs(a.pct) || a.item.code.localeCompare(b.item.code) || a.hubId.localeCompare(b.hubId),
  )
}

/** Savdogar uchun ishora: xaridorlar qimmatroq oladi — sotish, sotuvchilar arzonlatdi — sotib olish. */
export function moveSignal(m: Pick<PriceMove, 'side' | 'pct'>): 'sell' | 'buy' | null {
  if (m.side === 'bid' && m.pct > 0) return 'sell'
  if (m.side === 'ask' && m.pct < 0) return 'buy'
  return null
}

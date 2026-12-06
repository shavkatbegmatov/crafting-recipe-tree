import type { GameStorage } from '../api/gameStorage'
import { normCode, WIDE_SPREAD, type BestHubRow } from './craftProfit'
import { isStale, type HubBook, type StorageSale, type TradeRoute } from './trade'

/** Tiyinlardan kichik foyda/ortiq — yo'q deb hisoblanadi. */
const EPS = 0.005

export interface StorageSummary {
  /** Ombordagi mol turlari (barcha bazalar) */
  kinds: number
  /** Xaridori bor mol turlari */
  sellable: number
  /** Har mol eng foydali habda sotilsa — tushum (xaridori yo'q mollar kirmaydi) */
  revenue: number
  /** Boshqa habda joyidagidan qimmatroq sotiladigan mollar */
  better: number
  /** Ularning joyida sotishdan ortig'i, jami */
  gain: number
}

/** Bosh sahifa xulosasi uchun: o'yindagi omborlar va ularni hablarda sotish (storageSales natijasi). */
export function storageSummary(storages: GameStorage[], sales: StorageSale[]): StorageSummary {
  let revenue = 0
  let better = 0
  let gain = 0
  for (const s of sales) {
    revenue += s.options[0].sale.revenue
    if (s.gain != null && s.gain > EPS) {
      better += 1
      gain += s.gain
    }
  }
  return {
    kinds: storages.reduce((n, s) => n + s.items.filter((it) => it.amountKg > 0).length, 0),
    sellable: sales.length,
    revenue,
    better,
    gain,
  }
}

/**
 * Eng foydali craftlar — soatiga foyda bo'yicha. Sotish va xarid narxi juda farq qiladigan
 * (bozor suyuq emas, narx ishonchsiz) itemlar va `keep` rad etganlar (masalan, o'yinda yo'qlar)
 * chiqarib tashlanadi.
 */
export function topCrafts(rows: BestHubRow[], n: number, keep: (id: number) => boolean = () => true): BestHubRow[] {
  return rows
    .filter((r) => r.profit != null && r.profit > EPS && r.perHour != null
      && (r.spread == null || r.spread < WIDE_SPREAD) && keep(r.id))
    .sort((a, b) => b.perHour! - a.perHour! || a.id - b.id)
    .slice(0, n)
}

/**
 * Eng foydali savdo yo'llari — umumiy foyda bo'yicha, har itemdan bittadan (eng foydalisi):
 * bir itemning turli yo'llari bir xil sotuvchilardan oladi, xulosada takrorlanmasin.
 */
export function topRoutes(routes: TradeRoute[], n: number): TradeRoute[] {
  const seen = new Set<string>()
  const out: TradeRoute[] = []
  for (const r of [...routes].sort((a, b) => b.profit - a.profit)) {
    if (out.length >= n) break
    if (r.profit <= EPS) continue
    const key = normCode(r.code)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(r)
  }
  return out
}

export interface MarketFreshness {
  hubs: number
  /** Narxlari `STALE_HOURS` dan eski hablar */
  stale: number
  /** Eng yangi snapshot vaqti; hech qaysi habda yo'q bo'lsa null */
  latestAt: string | null
}

export function marketFreshness(hubs: HubBook[], now = Date.now()): MarketFreshness {
  let latestAt: string | null = null
  for (const h of hubs) {
    if (h.capturedAt && (!latestAt || Date.parse(h.capturedAt) > Date.parse(latestAt))) latestAt = h.capturedAt
  }
  return {
    hubs: hubs.length,
    stale: hubs.filter((h) => isStale(h.capturedAt, now)).length,
    latestAt,
  }
}

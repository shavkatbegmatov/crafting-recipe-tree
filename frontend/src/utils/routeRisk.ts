import type { MarketHubStats, MarketItemStats } from '../api/market'
import { normCode } from './craftProfit'
import { isStale, type HubBook, type TradeRoute } from './trade'

/**
 * Eski narxli hablar orqali o'tadigan yo'llarning ishonchliligi. Tranzitlar kamdan-kam
 * kuzatiladi va ularning NPC narxlari tashriflar orasida o'zgarib turadi (prod'da ±30–200%),
 * shuning uchun bir hafta oldingi narx bilan reysga chiqishdan oldin narx qanchalik
 * barqarorligini va eng yomon holatdagi foydani ko'rsatamiz.
 */

/** Kuzatilgan oraliq olinadigan davr, kun (backend'dagi eng uzun davr) */
export const RISK_DAYS = 30
/** Ko'rilgan eng past va eng yuqori narx farqi hozirgi narxning shu ulushidan oshmasa — barqaror */
export const STABLE_SPREAD = 0.1
/** "Barqaror" deyish uchun narx kamida shuncha soat davomida kuzatilgan bo'lishi kerak */
export const MIN_SEEN_HOURS = 24

export type Stability = 'stable' | 'volatile' | 'unknown'

export interface SideRisk {
  hubId: string
  /** ask — shu habda sotib olamiz (sotuvchilar narxi), bid — shu habda sotamiz */
  side: 'ask' | 'bid'
  /** Hozirgi (oxirgi snapshotdagi) eng yaxshi narx */
  current: number
  low: number | null
  high: number | null
  /** Narx qancha soat davomida kuzatilgan */
  hours: number
  stability: Stability
}

export interface RouteRisk {
  /** Faqat narxi eski tomonlar */
  sides: SideRisk[]
  /** Eng yomoni: o'zgaruvchan > noma'lum > barqaror */
  stability: Stability
  /**
   * Eski tomondagi narxlar davrdagi eng yomon darajaga qaytsa (sotish — eng pastiga, xarid —
   * eng qimmatiga) foyda; oraliq noma'lum bo'lsa — null
   */
  worstProfit: number | null
}

export type StatsIndex = Map<string, Map<string, MarketItemStats>>

/** Hab → (kod belgilarsiz) → item statistikasi. */
export function statsIndex(stats: readonly MarketHubStats[]): StatsIndex {
  return new Map(stats.map((h) => [h.baseId, new Map(h.items.map((i) => [normCode(i.code), i]))]))
}

function sideRisk(hubId: string, side: 'ask' | 'bid', current: number, st: MarketItemStats | undefined): SideRisk {
  const low = (side === 'ask' ? st?.seenLowAsk : st?.seenLowBid) ?? null
  const high = (side === 'ask' ? st?.seenHighAsk : st?.seenHighBid) ?? null
  const hours = st?.seenHours ?? 0
  let stability: Stability = 'unknown'
  if (low != null && high != null && current > 0) {
    if ((high - low) / current > STABLE_SPREAD) stability = 'volatile'
    else if (hours >= MIN_SEEN_HOURS) stability = 'stable'
  }
  return { hubId, side, current, low, high, hours, stability }
}

const RANK: Record<Stability, number> = { stable: 0, unknown: 1, volatile: 2 }

/** Yo'lning eski tomonlari bo'yicha xavf; ikkala hab ham yangi bo'lsa — null. */
export function routeRisk(
  route: TradeRoute,
  hubById: Map<string, HubBook>,
  index: StatsIndex,
  now = Date.now(),
): RouteRisk | null {
  const sides: SideRisk[] = []
  const from = hubById.get(route.from)
  const to = hubById.get(route.to)
  if (from && isStale(from.capturedAt, now)) {
    sides.push(sideRisk(route.from, 'ask', route.match.buyFrom, index.get(route.from)?.get(normCode(route.code))))
  }
  if (to && isStale(to.capturedAt, now)) {
    sides.push(sideRisk(route.to, 'bid', route.match.sellFrom, index.get(route.to)?.get(normCode(route.toCode))))
  }
  if (sides.length === 0) return null

  let worstProfit: number | null = null
  if (sides.every((s) => s.low != null && s.high != null && s.current > 0)) {
    // Order kitobi butunicha shu nisbatda siljigan deb olinadi
    let cost = route.cost
    let revenue = route.revenue
    for (const s of sides) {
      if (s.side === 'ask') cost *= Math.max(1, s.high! / s.current)
      else revenue *= Math.min(1, s.low! / s.current)
    }
    worstProfit = revenue - cost
  }
  const stability = sides.reduce<Stability>((acc, s) => (RANK[s.stability] > RANK[acc] ? s.stability : acc), 'stable')
  return { sides, stability, worstProfit }
}

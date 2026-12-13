/**
 * Foydali savdolar: joriy narxlarni habning odatiy narxi (so'nggi kunlardagi vaqt bo'yicha
 * og'irlikli mediana, backend `/market/stats`) bilan solishtirish.
 *
 * - Дешевле обычного — sotuvchilar odatdagidan arzon qo'ygan: hozir olib, keyin odatiy narxda
 *   (ordermen) yoki boshqa habda sotish mumkin.
 * - Дороже обычного — xaridorlar odatdagidan qimmat olmoqda: ombordagi molni hozir sotish payti.
 * - Перепродажа — bitta habda ordermen olib-sotish: eng yaxshi bid'dan bir pog'ona yuqori sotib
 *   olish (lekin odatiy bid'dan arzon emas) va eng yaxshi ask'dan bir pog'ona past sotish (lekin
 *   odatiy ask'dan qimmat emas). "O'lik" kitoblar (odatiy ask odatiy bid'dan juda yuqori) chiqmaydi.
 *
 * Eskirgan hablar (narxlar STALE_HOURS dan eski) va tarixi kam itemlar hisobga olinmaydi.
 */

import type { GameStorage } from '../api/gameStorage'
import type { MarketHubStats, MarketItemPrice, MarketItemStats, MarketOrder } from '../api/market'
import { normCode } from './craftProfit'
import { isStale, type HubBook } from './trade'

/** Odatiy narxga ishonish uchun item shuncha soat kuzatilgan bo'lishi kerak. */
export const MIN_STATS_HOURS = 6
export const MIN_STATS_SNAPSHOTS = 3
/** O'yindagi narx qadami (₣) — boshqalardan bir pog'ona oldinga o'tish uchun. */
export const TICK = 0.01
/**
 * Qayta sotish: odatiy ask odatiy bid'dan shuncha baravardan ko'p qimmat bo'lsa, kitob "o'lik" —
 * ikki tomon bir-biriga yaqinlashmaydi (masalan ask 10 000, bid 3), haqiqiy savdo yo'q.
 * Prod'da odatiy nisbat 1,2–1,5.
 */
export const MAX_FLIP_SPREAD = 3

export interface DealBase {
  hubId: string
  item: MarketItemPrice
  stats: MarketItemStats
}

export interface CheapDeal extends DealBase {
  ask: number
  typical: number
  /** Odatiy narxdan qancha arzon, % */
  discount: number
  /** Chegaradan arzon sotuvchilar hajmi (noma'lum bo'lsa 0) */
  qty: number
  cost: number
  /** Shu hajmni odatiy narxda sotsa — qo'shimcha foyda, ₣ */
  upside: number
}

export interface RichBid extends DealBase {
  bid: number
  typical: number
  /** Odatiy narxdan qancha qimmat, % */
  premium: number
  /** Chegaradan qimmat oladigan xaridorlar hajmi */
  qty: number
  revenue: number
  /** Odatiy narxdan ortiq tushum, ₣ */
  extra: number
  /** Foydalanuvchining shu habdagi omborida bor miqdor */
  stock: number | null
}

export interface FlipDeal extends DealBase {
  /** Sotib olish ordeni narxi va sotish ordeni narxi */
  buyAt: number
  sellAt: number
  /** Sotib olish narxi odatiy bid'gacha ko'tarildi (joriy eng yaxshi bid odatdagidan past) */
  raised: boolean
  /** Sotish narxi odatiy ask bilan cheklandi (joriy ask odatdagidan qimmat) */
  capped: boolean
  /** (sellAt − buyAt) / buyAt, % */
  margin: number
  perUnit: number
  /** askMoves + bidMoves — savdo faolligi */
  moves: number
}

type StatsIndex = Map<string, Map<string, MarketItemStats>>

export function statsIndex(stats: readonly MarketHubStats[]): StatsIndex {
  return new Map(stats.map((h) => [h.baseId, new Map(h.items.map((i) => [normCode(i.code), i]))]))
}

export const reliable = (s: MarketItemStats) => s.hours >= MIN_STATS_HOURS && s.snapshots >= MIN_STATS_SNAPSHOTS

const amountOf = (o: MarketOrder) => (o.amountKg != null && o.amountKg > 0 ? o.amountKg : 0)
const round2 = (v: number) => Math.round(v * 100) / 100

/** Yangi hablardagi itemlar va ularning ishonchli statistikasi. */
function* candidates(hubs: readonly HubBook[], index: StatsIndex, now: number): Generator<DealBase> {
  for (const h of hubs) {
    if (isStale(h.capturedAt, now)) continue
    const hubStats = index.get(h.id)
    if (!hubStats) continue
    const seen = new Set<string>()
    for (const item of h.items) {
      const key = normCode(item.code)
      if (seen.has(key)) continue
      seen.add(key)
      const stats = hubStats.get(key)
      if (stats && reliable(stats)) yield { hubId: h.id, item, stats }
    }
  }
}

/** Sotuvchilar odatdagidan kamida `minPct` % arzon qo'ygan itemlar; potensial foyda bo'yicha. */
export function cheapDeals(
  hubs: readonly HubBook[], stats: readonly MarketHubStats[], minPct: number, now = Date.now(),
): CheapDeal[] {
  const out: CheapDeal[] = []
  for (const c of candidates(hubs, statsIndex(stats), now)) {
    const typical = c.stats.typicalAsk
    const ask = c.item.bestAsk
    if (typical == null || ask == null || typical <= 0) continue
    const limit = typical * (1 - minPct / 100)
    if (ask > limit) continue
    let qty = 0
    let cost = 0
    for (const o of c.item.asks) {
      if (o.price > limit) continue
      const q = amountOf(o)
      qty += q
      cost += q * o.price
    }
    out.push({
      ...c, ask, typical, discount: ((typical - ask) / typical) * 100, qty, cost, upside: qty * typical - cost,
    })
  }
  return out.sort((a, b) => b.upside - a.upside || b.discount - a.discount)
}

/** Xaridorlar odatdagidan kamida `minPct` % qimmat olayotgan itemlar; ortiqcha tushum bo'yicha. */
export function richBids(
  hubs: readonly HubBook[], stats: readonly MarketHubStats[], storages: readonly GameStorage[], minPct: number,
  now = Date.now(),
): RichBid[] {
  const stock = new Map<string, number>()
  for (const s of storages) {
    for (const it of s.items) {
      if (it.amountKg <= 0) continue
      const key = `${s.baseId}|${normCode(it.code)}`
      stock.set(key, (stock.get(key) ?? 0) + it.amountKg)
    }
  }
  const out: RichBid[] = []
  for (const c of candidates(hubs, statsIndex(stats), now)) {
    const typical = c.stats.typicalBid
    const bid = c.item.bestBid
    if (typical == null || bid == null || typical <= 0) continue
    const limit = typical * (1 + minPct / 100)
    if (bid < limit) continue
    let qty = 0
    let revenue = 0
    for (const o of c.item.bids) {
      if (o.price < limit) continue
      const q = amountOf(o)
      qty += q
      revenue += q * o.price
    }
    out.push({
      ...c,
      bid,
      typical,
      premium: ((bid - typical) / typical) * 100,
      qty,
      revenue,
      extra: revenue - qty * typical,
      stock: stock.get(`${c.hubId}|${normCode(c.item.code)}`) ?? null,
    })
  }
  // Omborda bori birinchi — sotish uchun tayyor
  return out.sort((a, b) => Number(b.stock != null) - Number(a.stock != null) || b.extra - a.extra)
}

/**
 * Bitta habda ordermen olib-sotish: eng yaxshi bid'dan bir pog'ona yuqori olish va eng yaxshi
 * ask'dan bir pog'ona past sotish. Ikkala narx ham odatiy narxlar bilan cheklanadi: kimdir hozir
 * 1,00 lik "pastki" bid qo'ygan bo'lsa, o'shanga yaqin narxda hech kim sotmaydi — xarid odatiy
 * bid'dan arzon hisoblanmaydi; sotish esa odatiy ask'dan qimmat hisoblanmaydi. Ikkala tomonning
 * odatiy narxi bo'lishi va ular bir-biridan `MAX_FLIP_SPREAD` baravardan ko'p uzoq bo'lmasligi
 * kerak. `activeOnly` — ikkala tomonda ham davrda savdo bo'lgan itemlar (aks holda order to'lmay
 * turib qolishi mumkin).
 */
export function flipDeals(
  hubs: readonly HubBook[], stats: readonly MarketHubStats[], minPct: number, activeOnly: boolean,
  now = Date.now(),
): FlipDeal[] {
  const out: FlipDeal[] = []
  for (const c of candidates(hubs, statsIndex(stats), now)) {
    const { bestAsk, bestBid } = c.item
    const { typicalAsk, typicalBid } = c.stats
    if (bestAsk == null || bestBid == null || typicalAsk == null || typicalBid == null || typicalBid <= 0) continue
    if (typicalAsk > typicalBid * MAX_FLIP_SPREAD) continue
    if (activeOnly && (c.stats.askMoves < 1 || c.stats.bidMoves < 1)) continue
    const outbid = round2(bestBid + TICK)
    const raised = typicalBid > outbid
    const buyAt = raised ? round2(typicalBid) : outbid
    const undercut = round2(bestAsk - TICK)
    const capped = typicalAsk < undercut
    const sellAt = capped ? round2(typicalAsk) : undercut
    if (sellAt <= buyAt) continue
    const margin = ((sellAt - buyAt) / buyAt) * 100
    if (margin < minPct) continue
    out.push({
      ...c, buyAt, sellAt, raised, capped, margin, perUnit: sellAt - buyAt,
      moves: c.stats.askMoves + c.stats.bidMoves,
    })
  }
  return out.sort((a, b) => b.margin - a.margin)
}

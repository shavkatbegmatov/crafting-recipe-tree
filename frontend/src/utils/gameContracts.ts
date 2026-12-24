import type {
  GameActiveContract,
  GameCompanyShare,
  GameContractOffer,
  GameContracts,
  GameRequirement,
  GameShiftBonus,
  GameZone,
} from '../api/gameContracts'
import type { ContractRequirement } from '../api/contracts'
import { evaluateContract, type ContractEconomics, type StockEntry } from './contractEconomics'
import { roundQty } from './decimal'
import type { HubBook } from './trade'

/** Tanishuv loyihasi: smena bonusi va kompaniya ta'siri unga tegishli emas. */
const INTRODUCTION = 'Introduction'
/** Shundan eski ma'lumot "eskirgan" deb ko'rsatiladi (narxlardagidek). */
export const STALE_MS = 6 * 60 * 60 * 1000
/** Topshirish zonasiga o'tganda xarita masshtabi. */
const ZONE_SCALE = 4

export function isStale(capturedAt: string | null, now: number): boolean {
  return !capturedAt || now - Date.parse(capturedAt) > STALE_MS
}

/** Muddati tugamagan olingan kontraktlar (o'yin yopiq bo'lsa, tugagani saytda qolib ketadi). */
export function currentContracts(data: GameContracts | undefined, now: number): GameActiveContract[] {
  return (data?.active ?? []).filter((c) => !c.expiresAt || Date.parse(c.expiresAt) > now)
}

/** Katalogda bor talablar — kalkulyator, ombor va bozor hisobi uchun. */
export function knownRequirements(reqs: readonly GameRequirement[]): ContractRequirement[] {
  return reqs.flatMap((r) =>
    r.itemId == null ? [] : [{ itemId: r.itemId, requiredQuantity: r.required, deliveredQuantity: r.delivered }],
  )
}

/** Olingan kontraktdagi bonus: faqat birinchi topshirish mukofotini ko'paytiradi. */
export function activeBonus(c: Pick<GameActiveContract, 'bonusCoef' | 'deliveredCount'>): number {
  return c.bonusCoef > 1 && c.deliveredCount === 0 ? c.bonusCoef : 1
}

export function bonusReady(bonus: GameShiftBonus, now: number): boolean {
  if (bonus.coef <= 1) return false
  return bonus.available || (bonus.readyAt != null && Date.parse(bonus.readyAt) <= now)
}

/** Taklif olinsa birinchi topshirishda ishlaydigan bonus. */
export function offerBonus(o: GameContractOffer, bonus: GameShiftBonus, now: number): number {
  return o.stage.project !== INTRODUCTION && o.reward > 0 && bonusReady(bonus, now) ? bonus.coef : 1
}

/**
 * Ombor qoplami va bozor narxi. Biror talab katalogda bo'lmasa, xarajat to'liq emas ("≥") —
 * sof foyda va "hammasi omborda" ko'rsatilmaydi.
 */
export function evaluateGame(
  reqs: readonly GameRequirement[],
  reward: number,
  stock: Map<number, StockEntry>,
  hubs: HubBook[],
): ContractEconomics {
  const requirements = knownRequirements(reqs)
  const e = evaluateContract({ requirements, reward: reqs.length > 0 ? reward : null }, stock, hubs)
  if (requirements.length === reqs.length) return e
  return {
    ...e, totalComplete: false, remainingComplete: false, missingComplete: false, readyFromStock: false,
    netProfit: null, profitPct: null,
  }
}

export interface PickupStop {
  baseName: string
  items: { code: string; qty: number; pieces: boolean }[]
}

export interface PickupPlan {
  /** Hamma qolgan talab birdan yetarli bazalar — zaxirasi ko'pi oldin. */
  bases: string[]
  /** Bunday baza bo'lmasa: qaysi bazadan nimani olish (borib olinadigan bazalar kamroq bo'ladigan qilib). */
  stops: PickupStop[]
}

/** Qolgan materiallar qaysi bazalar omborida. Baza bo'yicha ma'lumot bo'lmasa (yoki hech narsa yo'q) — null. */
export function pickupPlan(reqs: readonly GameRequirement[], economics: ContractEconomics): PickupPlan | null {
  const needs = reqs
    .filter((r) => r.delivered < r.required)
    .map((r) => {
      const ev = r.itemId != null ? economics.requirements.get(r.itemId) : undefined
      return { code: r.code, pieces: r.pieces, left: ev?.left ?? r.required - r.delivered, sources: ev?.sources ?? [] }
    })
  const names = [...new Set(needs.flatMap((n) => n.sources.map((s) => s.baseName)))]
  if (names.length === 0) return null
  const qtyAt = (n: (typeof needs)[number], base: string) => n.sources.find((s) => s.baseName === base)?.qty ?? 0

  const bases = names
    .map((name) => ({ name, times: Math.min(...needs.map((n) => qtyAt(n, name) / n.left)) }))
    .filter((b) => b.times >= 1)
    .sort((a, b) => b.times - a.times)
    .map((b) => b.name)
  if (bases.length > 0) return { bases, stops: [] }

  // Boriladigan bazalar: har safar eng ko'p talabni yopadigani (avval to'liq yopilganlar soni, keyin ulushlar yig'indisi)
  const left = new Map(needs.map((n) => [n.code, n.left]))
  const rest = new Set(names)
  const visit: string[] = []
  while (rest.size > 0) {
    let best: { name: string; closed: number; share: number } | null = null
    for (const name of rest) {
      let closed = 0
      let share = 0
      for (const n of needs) {
        const need = left.get(n.code)!
        const qty = Math.min(need, qtyAt(n, name))
        if (qty <= 0) continue
        if (qty >= need) closed++
        share += qty / n.left
      }
      if (share > 0 && (!best || closed > best.closed || (closed === best.closed && share > best.share))) {
        best = { name, closed, share }
      }
    }
    if (!best) break
    const { name } = best
    for (const n of needs) left.set(n.code, Math.max(0, roundQty(left.get(n.code)! - qtyAt(n, name))))
    visit.push(name)
    rest.delete(name)
  }

  // Taqsimlash: material bitta bazada yetarli bo'lsa — faqat o'sha yerdan, aks holda zaxirasi ko'pidan boshlab
  const items = new Map<string, PickupStop['items']>(visit.map((name) => [name, []]))
  for (const n of needs) {
    const whole = visit.find((name) => qtyAt(n, name) >= n.left)
    const from = whole ? [whole] : [...visit].sort((a, b) => qtyAt(n, b) - qtyAt(n, a))
    let need = n.left
    for (const name of from) {
      const qty = roundQty(Math.min(need, qtyAt(n, name)))
      if (qty <= 0) continue
      items.get(name)!.push({ code: n.code, qty, pieces: n.pieces })
      need = roundQty(need - qty)
    }
  }
  const stops = visit.map((baseName) => ({ baseName, items: items.get(baseName)! })).filter((s) => s.items.length > 0)
  return { bases: [], stops }
}

export interface OfferRow {
  offer: GameContractOffer
  bonus: number
  economics: ContractEconomics
  /** Ombordagi bilan nechta to'liq topshirish chiqadi (talabsiz yoki noma'lum itemda null). */
  fromStock: number | null
}

export function offerRows(
  data: GameContracts | undefined,
  stock: Map<number, StockEntry>,
  hubs: HubBook[],
  now: number,
): OfferRow[] {
  return (data?.offers ?? []).map((offer) => {
    const bonus = offerBonus(offer, data!.bonus, now)
    return {
      offer,
      bonus,
      economics: evaluateGame(offer.requirements, offer.reward * bonus, stock, hubs),
      fromStock: deliveriesFromStock(offer.requirements, stock),
    }
  })
}

/** Sof foydasi eng katta taklif. Solishtiradigan kamida ikkita taklif va musbat foyda bo'lsa. */
export function bestOffer(rows: readonly OfferRow[]): number | null {
  const known = rows.flatMap((r, i) => (r.economics.netProfit == null ? [] : [{ i, profit: r.economics.netProfit }]))
  if (known.length < 2) return null
  const best = known.reduce((a, b) => (b.profit > a.profit ? b : a))
  return best.profit > 0 ? best.i : null
}

export function deliveriesFromStock(
  reqs: readonly GameRequirement[],
  stock: Map<number, StockEntry>,
): number | null {
  if (reqs.length === 0 || reqs.some((r) => r.itemId == null)) return null
  const n = Math.min(
    ...reqs.map((r) => (r.required > 0 ? (stock.get(r.itemId!)?.total ?? 0) / r.required : Infinity)),
  )
  return Number.isFinite(n) ? Math.floor(n + 1e-9) : null
}

export function zoneLink(zone: GameZone): string {
  return `/map?x=${zone.x}&y=${zone.y}&z=${ZONE_SCALE}`
}

export interface CompanyRow extends GameCompanyShare {
  /** Mavsumdagi ulushi (0..1). */
  share: number
}

/** Kompaniyalar ta'siri kattasidan; hali hech kim kiritmagan bo'lsa — bo'sh. */
export function companyRows(companies: readonly GameCompanyShare[]): CompanyRow[] {
  const sum = companies.reduce((a, c) => a + c.total, 0)
  if (sum <= 0) return []
  return companies.map((c) => ({ ...c, share: c.total / sum })).sort((a, b) => b.total - a.total)
}

export type SeasonPhase = { phase: 'active' | 'final'; until: string } | { phase: 'over'; until: null } | null

/** Mavsum bosqichi: faol qism, natija belgilangan (kontrakt ta'sirga qo'shilmaydi) yoki tugagan. */
export function seasonPhase(data: Pick<GameContracts, 'seasonBoundary' | 'seasonEnd'>, now: number): SeasonPhase {
  const { seasonBoundary, seasonEnd } = data
  if (seasonBoundary && Date.parse(seasonBoundary) > now) return { phase: 'active', until: seasonBoundary }
  if (seasonEnd && Date.parse(seasonEnd) > now) return { phase: 'final', until: seasonEnd }
  return seasonEnd ? { phase: 'over', until: null } : null
}

/** Kalkulyatorga havola: `need=ID:MIQDOR,...` — qaysi kontraktdanligi `for` da. */
export function calculatorLink(items: readonly { id: number; quantity: number }[], label: string): string {
  const need = items.map((i) => `${i.id}:${roundQty(i.quantity)}`).join(',')
  return `/calculator?need=${need}&for=${encodeURIComponent(label)}`
}

export function parseNeed(raw: string | null): { id: number; quantity: number }[] {
  if (!raw) return []
  const seen = new Set<number>()
  return raw.split(',').slice(0, 64).flatMap((part) => {
    const [id, quantity] = part.split(':').map(Number)
    if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(quantity) || quantity <= 0 || seen.has(id)) return []
    seen.add(id)
    return [{ id, quantity: roundQty(quantity) }]
  })
}

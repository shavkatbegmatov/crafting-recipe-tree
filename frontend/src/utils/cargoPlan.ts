/**
 * Reys rejasi: bitta habdan ikkinchisiga bir reysda nima yuklash foydaliroq — trum sig'imi (kg)
 * va (berilsa) byudjet doirasida. Har item uchun arbitraj bo'laklari olinadi (arzon sotuvchidan
 * qimmat xaridorga) va hamma itemlarning bo'laklari foydaliligi bo'yicha tanlanadi.
 *
 * Ikki tartib sinab ko'riladi: 1 kg ga foyda (trum cheklasa eng yaxshisi) va 1 ₣ ga foyda (byudjet
 * cheklasa) — qaysi biri ko'proq foyda bersa, o'sha olinadi. Bitta item ichida ikkala tartibda ham
 * bo'laklar order kitobi bo'yicha ketma-ket keladi (foyda kamayib boradi). Dona bilan sanaladigan
 * itemlar kirmaydi: ularning og'irligi noma'lum.
 */

import type { MarketItemPrice } from '../api/market'
import { normCode } from './craftProfit'
import { matchSegments, type HubBook, type MatchSegment } from './trade'

const EPS = 1e-9

export interface CargoLine {
  code: string
  item: MarketItemPrice
  qty: number
  cost: number
  revenue: number
  profit: number
  /** Olish narxlari oralig'i: eng arzonidan eng qimmatigacha */
  buyFrom: number
  buyTo: number
  /** Sotish narxlari: eng qimmatidan eng arzonigacha */
  sellFrom: number
  sellTo: number
}

export type CargoLimit = 'capacity' | 'budget' | 'market'

export interface CargoPlan {
  from: string
  to: string
  /** Ikki habning snapshotlaridan eskisi */
  oldestAt: string | null
  /** Foydasi bo'yicha, kattasi birinchi */
  lines: CargoLine[]
  qty: number
  cost: number
  revenue: number
  profit: number
  /** Nima to'xtatdi: trum to'ldi, pul tugadi yoki foydali buyurtmalar qolmadi */
  limitedBy: CargoLimit
}

type Seg = MatchSegment & { key: string; item: MarketItemPrice }

function segmentsOf(from: HubBook, to: HubBook): Seg[] {
  const bids = new Map(to.items.map((m) => [normCode(m.code), m]))
  const out: Seg[] = []
  for (const m of from.items) {
    if (m.pieces || m.asks.length === 0) continue
    const key = normCode(m.code)
    const n = bids.get(key)
    if (!n || n.pieces || n.bids.length === 0) continue
    for (const s of matchSegments(m.asks, n.bids)) out.push({ ...s, key, item: m })
  }
  return out
}

function fill(segs: Seg[], capacity: number, budget: number | null) {
  let capLeft = capacity
  let moneyLeft = budget ?? Infinity
  const lines = new Map<string, CargoLine>()
  for (const s of segs) {
    if (capLeft <= EPS || moneyLeft <= EPS) break
    const q = Math.min(s.qty, capLeft, moneyLeft / s.buy)
    if (q <= EPS) continue
    capLeft -= q
    moneyLeft -= q * s.buy
    const line = lines.get(s.key)
    if (!line) {
      lines.set(s.key, {
        code: s.item.code, item: s.item, qty: q, cost: q * s.buy, revenue: q * s.sell, profit: q * (s.sell - s.buy),
        buyFrom: s.buy, buyTo: s.buy, sellFrom: s.sell, sellTo: s.sell,
      })
    } else {
      line.qty += q
      line.cost += q * s.buy
      line.revenue += q * s.sell
      line.profit += q * (s.sell - s.buy)
      line.buyTo = s.buy
      line.sellTo = s.sell
    }
  }
  const limitedBy: CargoLimit = capLeft <= EPS ? 'capacity' : moneyLeft <= EPS ? 'budget' : 'market'
  return { lines: [...lines.values()], limitedBy }
}

/** Bitta yo'nalish uchun reja; foydali hech narsa bo'lmasa null. */
export function cargoPlan(from: HubBook, to: HubBook, capacity: number, budget: number | null = null): CargoPlan | null {
  if (!(capacity > 0) || (budget != null && !(budget > 0))) return null
  const segs = segmentsOf(from, to)
  if (segs.length === 0) return null

  // Barqaror tartib: teng foydada avval kelgan (bir item ichida — kitob bo'yicha oldingi) bo'lak birinchi
  const byKg = [...segs].sort((a, b) => b.sell - b.buy - (a.sell - a.buy))
  const byMoney = [...segs].sort((a, b) => (b.sell - b.buy) / b.buy - (a.sell - a.buy) / a.buy)
  const total = (r: ReturnType<typeof fill>) => r.lines.reduce((s, l) => s + l.profit, 0)
  const a = fill(byKg, capacity, budget)
  const best = budget == null ? a : (() => {
    const b = fill(byMoney, capacity, budget)
    return total(b) > total(a) + EPS ? b : a
  })()

  const lines = best.lines.sort((x, y) => y.profit - x.profit)
  if (lines.length === 0) return null
  const sum = (f: (l: CargoLine) => number) => lines.reduce((s, l) => s + f(l), 0)
  const oldest = [from.capturedAt, to.capturedAt].filter((x): x is string => !!x).sort((x, y) => Date.parse(x) - Date.parse(y))[0] ?? null
  return {
    from: from.id,
    to: to.id,
    oldestAt: oldest,
    lines,
    qty: sum((l) => l.qty),
    cost: sum((l) => l.cost),
    revenue: sum((l) => l.revenue),
    profit: sum((l) => l.profit),
    limitedBy: best.limitedBy,
  }
}

/**
 * Barcha yo'nalishlar rejalari — foydasi bo'yicha. `fromId`/`toId` berilsa, faqat shu habdan
 * (shu habga) ketadiganlari.
 */
export function cargoPlans(
  hubs: readonly HubBook[],
  capacity: number,
  budget: number | null = null,
  fromId = '',
  toId = '',
): CargoPlan[] {
  const out: CargoPlan[] = []
  for (const f of hubs) {
    if (fromId && f.id !== fromId) continue
    for (const t of hubs) {
      if (t.id === f.id || (toId && t.id !== toId)) continue
      const p = cargoPlan(f, t, capacity, budget)
      if (p) out.push(p)
    }
  }
  return out.sort((x, y) => y.profit - x.profit)
}

/** Borib-qaytish: `from` habidan `to` ga yuk, keyin `to` dan `from` ga qaytish yuki. */
export interface RoundTrip {
  /** Boshlanish habi */
  from: string
  to: string
  /** Borish va qaytish rejalari; foydali yuk bo'lmasa null — bo'sh uchiladi */
  out: CargoPlan | null
  back: CargoPlan | null
  /** Ikki reys foydasi */
  profit: number
}

/**
 * Ikki reys rejasi. Byudjet berilsa, qaytish yukiga birinchi reys foydasi ham qo'shiladi:
 * birinchi yuk `to` habida sotilgach, qaytish yuki sotib olinadi.
 */
export function roundTrip(a: HubBook, b: HubBook, capacity: number, budget: number | null = null): RoundTrip | null {
  const out = cargoPlan(a, b, capacity, budget)
  const back = cargoPlan(b, a, capacity, budget == null ? null : budget + (out?.profit ?? 0))
  if (!out && !back) return null
  return { from: a.id, to: b.id, out, back, profit: (out?.profit ?? 0) + (back?.profit ?? 0) }
}

/**
 * Har ikki hab jufti uchun bitta borib-qaytish — foydasi bo'yicha. Qaysi habdan boshlash `fromId`
 * (boshlanish) va `toId` (ikkinchi hab) bilan belgilanadi; berilmasa, foydasi kattaroq tomondan
 * (teng bo'lsa — borish yuki kattarog'idan) boshlanadi.
 */
export function roundTrips(
  hubs: readonly HubBook[],
  capacity: number,
  budget: number | null = null,
  fromId = '',
  toId = '',
): RoundTrip[] {
  const out: RoundTrip[] = []
  const outProfit = (r: RoundTrip) => r.out?.profit ?? 0
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      let best: RoundTrip | null = null
      for (const [a, b] of [[hubs[i], hubs[j]], [hubs[j], hubs[i]]]) {
        if ((fromId && a.id !== fromId) || (toId && b.id !== toId)) continue
        const r = roundTrip(a, b, capacity, budget)
        if (!r) continue
        if (!best || r.profit > best.profit + EPS
          || (Math.abs(r.profit - best.profit) <= EPS && outProfit(r) > outProfit(best) + EPS)) best = r
      }
      if (best) out.push(best)
    }
  }
  return out.sort((x, y) => y.profit - x.profit)
}

/**
 * Reys rejasi: bitta habdan ikkinchisiga bir reysda nima yuklash foydaliroq — trum sig'imi (kg)
 * va (berilsa) byudjet doirasida. Har item uchun arbitraj bo'laklari olinadi (arzon sotuvchidan
 * qimmat xaridorga) va hamma itemlarning bo'laklari foydaliligi bo'yicha tanlanadi.
 *
 * Ikki tartib sinab ko'riladi: 1 kg ga foyda (trum cheklasa eng yaxshisi) va 1 ₣ ga foyda (byudjet
 * cheklasa) — qaysi biri ko'proq foyda bersa, o'sha olinadi. Bitta item ichida ikkala tartibda ham
 * bo'laklar order kitobi bo'yicha ketma-ket keladi (foyda kamayib boradi). Dona bilan sanaladigan
 * itemlar kirmaydi: ularning og'irligi noma'lum.
 *
 * Jo'nash habidagi omboringiz berilsa, undagi tovarlar ham yuklanadi: ular sotib olinmaydi (pul
 * ketmaydi), lekin joyida sotishdan voz kechiladi — foydasi joyida sotishdan ortig'i
 * ({@link stockSupply}). Bir itemning ombordagisi va sotib olinadigani manzildagi bitta xaridorlar
 * navbatiga tushadi: avval arzonrog'i (odatda ombordagisi).
 */

import type { GameStorageItem } from '../api/gameStorage'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { normCode } from './craftProfit'
import { matchSupply, stockSupply, type HubBook, type MatchSegment, type SupplyLot } from './trade'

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
  /**
   * Omboringizdan: sotib olinmaydi. Bunda `cost` — joyida sotilsa tushadigan pul (voz kechiladi),
   * `buyFrom`/`buyTo` — joydagi narxlar (0 — joyida bunchasini olishmaydi).
   */
  own: boolean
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
  /** Sotib olishga ketadigan pul (ombordagilarsiz) */
  cost: number
  revenue: number
  /** Sotishdan tushum minus xarid va ombordagini joyida sotish tushumi */
  profit: number
  /** Ombordan olinadigan miqdor va uni joyida sotish tushumi */
  ownQty: number
  ownValue: number
  /** Nima to'xtatdi: trum to'ldi, pul tugadi yoki foydali buyurtmalar qolmadi */
  limitedBy: CargoLimit
}

type Seg = MatchSegment & { key: string; item: MarketItemPrice }

/** Omborning kg bilan sanaladigan tovarlari — item kodi bo'yicha jami. */
function stockAmounts(stock: readonly GameStorageItem[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const it of stock) {
    if (it.pieces || !(it.amountKg > 0)) continue
    const key = normCode(it.code)
    out.set(key, (out.get(key) ?? 0) + it.amountKg)
  }
  return out
}

const usableAsks = (asks: MarketOrder[]): SupplyLot[] =>
  asks
    .filter((o) => (o.amountKg ?? 0) > 0 && Number.isFinite(o.price) && o.price > 0)
    .map((o) => ({ qty: o.amountKg ?? 0, price: o.price }))

function segmentsOf(from: HubBook, to: HubBook, stock: readonly GameStorageItem[]): Seg[] {
  const sellers = new Map(from.items.filter((m) => !m.pieces).map((m) => [normCode(m.code), m]))
  const own = stockAmounts(stock)
  const out: Seg[] = []
  for (const n of to.items) {
    if (n.pieces || n.bids.length === 0) continue
    const key = normCode(n.code)
    const m = sellers.get(key)
    const amount = own.get(key) ?? 0
    const supply = [
      ...(amount > 0 ? stockSupply(amount, m?.bids ?? []) : []),
      ...(m ? usableAsks(m.asks) : []),
    ].sort((x, y) => x.price - y.price) // barqaror: teng narxda ombordagisi birinchi
    if (supply.length === 0) continue
    // Sotib olinadigan qatorda hab tovari (jo'nash), ombordagida — manzildagisi (nomi va rasmi uchun)
    for (const s of matchSupply(supply, n.bids)) out.push({ ...s, key, item: s.own || !m ? n : m })
  }
  return out
}

function fill(segs: Seg[], capacity: number, budget: number | null) {
  let capLeft = capacity
  let moneyLeft = budget ?? Infinity
  const lines = new Map<string, CargoLine>()
  for (const s of segs) {
    if (capLeft <= EPS) break
    // Ombordagisi pulsiz: byudjet tugagan bo'lsa ham yuklanadi
    if (!s.own && moneyLeft <= EPS) continue
    const q = Math.min(s.qty, capLeft, s.own ? Infinity : moneyLeft / s.buy)
    if (q <= EPS) continue
    capLeft -= q
    if (!s.own) moneyLeft -= q * s.buy
    const key = s.own ? `${s.key}#own` : s.key
    const line = lines.get(key)
    if (!line) {
      lines.set(key, {
        code: s.item.code, item: s.item, qty: q, cost: q * s.buy, revenue: q * s.sell, profit: q * (s.sell - s.buy),
        buyFrom: s.buy, buyTo: s.buy, sellFrom: s.sell, sellTo: s.sell, own: s.own,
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

/**
 * Bitta yo'nalish uchun reja; foydali hech narsa bo'lmasa null.
 * @param stock jo'nash habidagi omboringiz (bo'lmasa — faqat sotib olinadiganlar)
 */
export function cargoPlan(
  from: HubBook,
  to: HubBook,
  capacity: number,
  budget: number | null = null,
  stock: readonly GameStorageItem[] = [],
): CargoPlan | null {
  if (!(capacity > 0) || (budget != null && !(budget > 0))) return null
  const segs = segmentsOf(from, to, stock)
  if (segs.length === 0) return null

  // Barqaror tartib: teng foydada avval kelgan (bir item ichida — kitob bo'yicha oldingi) bo'lak birinchi
  const perKg = (x: Seg) => x.sell - x.buy
  const byKg = [...segs].sort((a, b) => perKg(b) - perKg(a))
  // 1 ₣ ga foyda: ombordagisi pulsiz — oldinda, o'zaro 1 kg ga foyda bo'yicha
  const byMoney = [...segs].sort((a, b) =>
    a.own !== b.own ? (a.own ? -1 : 1) : a.own ? perKg(b) - perKg(a) : perKg(b) / b.buy - perKg(a) / a.buy)
  const total = (r: ReturnType<typeof fill>) => r.lines.reduce((s, l) => s + l.profit, 0)
  const a = fill(byKg, capacity, budget)
  const best = budget == null ? a : (() => {
    const b = fill(byMoney, capacity, budget)
    return total(b) > total(a) + EPS ? b : a
  })()

  const lines = best.lines.sort((x, y) => y.profit - x.profit)
  if (lines.length === 0) return null
  const sum = (f: (l: CargoLine) => number) => lines.reduce((s, l) => s + f(l), 0)
  const ownValue = sum((l) => (l.own ? l.cost : 0))
  const oldest = [from.capturedAt, to.capturedAt].filter((x): x is string => !!x).sort((x, y) => Date.parse(x) - Date.parse(y))[0] ?? null
  return {
    from: from.id,
    to: to.id,
    oldestAt: oldest,
    lines,
    qty: sum((l) => l.qty),
    cost: sum((l) => l.cost) - ownValue,
    revenue: sum((l) => l.revenue),
    profit: sum((l) => l.profit),
    ownQty: sum((l) => (l.own ? l.qty : 0)),
    ownValue,
    limitedBy: best.limitedBy,
  }
}

/** Omborlaringiz baza bo'yicha: reysga jo'nash habidagisi qo'shiladi. */
export type Stocks = ReadonlyMap<string, readonly GameStorageItem[]>
const NO_STOCKS: Stocks = new Map()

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
  stocks: Stocks = NO_STOCKS,
): CargoPlan[] {
  const out: CargoPlan[] = []
  for (const f of hubs) {
    if (fromId && f.id !== fromId) continue
    for (const t of hubs) {
      if (t.id === f.id || (toId && t.id !== toId)) continue
      const p = cargoPlan(f, t, capacity, budget, stocks.get(f.id))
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
 * Ikki reys rejasi. Byudjet berilsa, qaytish yukiga birinchi reysdagi pul ortig'i ham qo'shiladi:
 * birinchi yuk `to` habida sotilgach, qaytish yuki sotib olinadi. Har reysga jo'nash habidagi
 * omboringiz qo'shiladi.
 */
export function roundTrip(
  a: HubBook,
  b: HubBook,
  capacity: number,
  budget: number | null = null,
  stocks: Stocks = NO_STOCKS,
): RoundTrip | null {
  const out = cargoPlan(a, b, capacity, budget, stocks.get(a.id))
  const cash = out ? out.revenue - out.cost : 0
  const back = cargoPlan(b, a, capacity, budget == null ? null : budget + cash, stocks.get(b.id))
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
  stocks: Stocks = NO_STOCKS,
): RoundTrip[] {
  const out: RoundTrip[] = []
  const outProfit = (r: RoundTrip) => r.out?.profit ?? 0
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      let best: RoundTrip | null = null
      for (const [a, b] of [[hubs[i], hubs[j]], [hubs[j], hubs[i]]]) {
        if ((fromId && a.id !== fromId) || (toId && b.id !== toId)) continue
        const r = roundTrip(a, b, capacity, budget, stocks)
        if (!r) continue
        if (!best || r.profit > best.profit + EPS
          || (Math.abs(r.profit - best.profit) <= EPS && outProfit(r) > outProfit(best) + EPS)) best = r
      }
      if (best) out.push(best)
    }
  }
  return out.sort((x, y) => y.profit - x.profit)
}

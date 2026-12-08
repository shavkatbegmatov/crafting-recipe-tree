/**
 * Market vaqt shkalasi uchun sof yordamchilar: snapshotlar ro'yxati, qidiruv, ustunlar va ikki
 * snapshot orasidagi farq (narxlar, order kitobi). React'ga bog'liq emas — marketTimeline.test.ts.
 */
import type { MarketItemPrice, MarketOrder, MarketTimeline } from '../api/market'

/** Vaqt shkalasidagi bitta snapshot. */
export interface SnapshotRef {
  id: number
  /** unix ms */
  t: number
  items: number
  /** Oldingi snapshotga nisbatan narxi o'zgargan (yoki yangi) itemlar soni. */
  changed: number
  /** Narxi o'sha, faqat order'lar hajmi o'zgargan itemlar soni. */
  volumes: number
  screenshot: boolean
}

export function parseTimeline(raw: MarketTimeline['snapshots'] | undefined): SnapshotRef[] {
  return (raw ?? []).map(([id, t, items, changed, shot, volumes]) => ({
    id, t, items, changed, volumes: volumes ?? 0, screenshot: shot === 1,
  }))
}

/** `t` paytida amalda bo'lgan snapshot: `t` dan kech bo'lmagan eng so'nggisi; hammasi keyin bo'lsa -1. */
export function snapshotAt(refs: readonly SnapshotRef[], t: number): number {
  let lo = 0
  let hi = refs.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (refs[mid].t <= t) {
      ans = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return ans
}

/** Vaqt bo'yicha eng yaqin snapshot indeksi; ro'yxat bo'sh bo'lsa -1. */
export function nearestSnapshot(refs: readonly SnapshotRef[], t: number): number {
  if (refs.length === 0) return -1
  const i = snapshotAt(refs, t)
  if (i < 0) return 0
  if (i === refs.length - 1) return i
  return t - refs[i].t <= refs[i + 1].t - t ? i : i + 1
}

/** Vaqt shkalasidagi bitta ustun: shu piksel oralig'iga tushgan snapshotlar. */
export interface TimelineBin {
  /** Ustun chap chegarasi, px */
  x: number
  /** Eng ko'p narx o'zgarishi (ustun balandligi shunga qarab) */
  max: number
  /** Ustunda faqat hajmi o'zgargan snapshot bor */
  volumes: boolean
  count: number
}

/**
 * Snapshotlarni `binPx` kenglikdagi ustunlarga yig'adi — kuniga yuzlab snapshot bo'lsa ham
 * shkala bir necha yuz element bilan chiziladi.
 */
export function binSnapshots(
  refs: readonly SnapshotRef[], t0: number, t1: number, width: number, binPx = 3,
): TimelineBin[] {
  if (width <= 0 || t1 <= t0) return []
  const n = Math.max(1, Math.floor(width / binPx))
  const bins = new Map<number, TimelineBin>()
  for (const r of refs) {
    if (r.t < t0 || r.t > t1) continue
    const k = Math.min(n - 1, Math.floor(((r.t - t0) / (t1 - t0)) * n))
    const b = bins.get(k)
    if (b) {
      b.max = Math.max(b.max, r.changed)
      b.volumes ||= r.volumes > 0
      b.count++
    } else {
      bins.set(k, { x: (k * width) / n, max: r.changed, volumes: r.volumes > 0, count: 1 })
    }
  }
  return [...bins.values()].sort((a, b) => a.x - b.x)
}

/**
 * Ustun balandligi ulushi (0..1): narx o'zgarishi soniga qarab (ildiz shkala) 0,4..1; faqat hajm
 * o'zgargan — 0,3; hech narsa — 0,15.
 */
export function barShare(changed: number, maxChanged: number, volumes = false): number {
  if (changed <= 0 || maxChanged <= 0) return volumes ? 0.3 : 0.15
  return 0.4 + 0.6 * Math.sqrt(Math.min(1, changed / maxChanged))
}

export type Direction = -1 | 0 | 1

/** Itemning oldingi snapshotga nisbatan o'zgarishi. */
export interface ItemDiff {
  /** Oldingi snapshotda bu item yo'q edi */
  isNew: boolean
  /** Eng yaxshi narx (ask yoki bid) o'zgargan; `false` — faqat order'lar hajmi o'zgargan */
  price: boolean
  prevAsk: number | null
  prevBid: number | null
  ask: Direction
  bid: Direction
  prevAskVolume: number | null
  prevBidVolume: number | null
}

function sameNum(a: number | null, b: number | null): boolean {
  return a == null ? b == null : b != null && Math.abs(a - b) < 1e-9
}

function direction(cur: number | null, prev: number | null): Direction {
  if (cur == null || prev == null || sameNum(cur, prev)) return 0
  return cur > prev ? 1 : -1
}

/**
 * Ikki snapshot farqi: eng yaxshi narxi (ask/bid) yoki order'lar hajmi o'zgargan, yangi va yo'qolgan
 * itemlar. Backend vaqt shkalasidagi `changed` / `volumes` bilan bir xil qoida.
 */
export function diffItems(
  cur: readonly MarketItemPrice[], prev: readonly MarketItemPrice[],
): { changed: Map<string, ItemDiff>; removed: MarketItemPrice[] } {
  const before = new Map(prev.map((p) => [p.code, p]))
  const changed = new Map<string, ItemDiff>()
  for (const it of cur) {
    const p = before.get(it.code)
    if (!p) {
      changed.set(it.code, {
        isNew: true, price: true, prevAsk: null, prevBid: null, ask: 0, bid: 0, prevAskVolume: null, prevBidVolume: null,
      })
      continue
    }
    before.delete(it.code)
    const price = !sameNum(it.bestAsk, p.bestAsk) || !sameNum(it.bestBid, p.bestBid)
    const volume = !sameNum(it.askVolumeKg, p.askVolumeKg) || !sameNum(it.bidVolumeKg, p.bidVolumeKg)
    if (price || volume) {
      changed.set(it.code, {
        isNew: false,
        price,
        prevAsk: p.bestAsk,
        prevBid: p.bestBid,
        ask: direction(it.bestAsk, p.bestAsk),
        bid: direction(it.bestBid, p.bestBid),
        prevAskVolume: p.askVolumeKg,
        prevBidVolume: p.bidVolumeKg,
      })
    }
  }
  return { changed, removed: [...before.values()] }
}

/** Order kitobidagi qator va oldingi snapshotga nisbatan holati. */
export interface OrderRow extends MarketOrder {
  status: 'new' | 'changed' | 'same'
  /** Miqdor o'zgarishi (`changed` da) */
  delta: number | null
}

const orderKey = (o: MarketOrder) => `${o.price}|${o.owner ?? ''}|${o.npc ? 1 : 0}`

/**
 * Order kitobi farqi. Order narx, egasi va NPC belgisi bo'yicha moslanadi: mos kelmagani — yangi,
 * miqdori boshqa — o'zgargan; oldingi snapshotda bo'lib, endi yo'qlari — `removed`.
 * `prev` yo'q bo'lsa (solishtirish mumkin emas) hammasi `same`.
 */
export function diffOrders(
  cur: readonly MarketOrder[], prev: readonly MarketOrder[] | undefined,
): { rows: OrderRow[]; removed: MarketOrder[] } {
  if (!prev) return { rows: cur.map((o) => ({ ...o, status: 'same', delta: null })), removed: [] }
  const pool = new Map<string, MarketOrder[]>()
  for (const o of prev) {
    const k = orderKey(o)
    const list = pool.get(k)
    if (list) list.push(o)
    else pool.set(k, [o])
  }
  const rows: OrderRow[] = cur.map((o) => {
    const p = pool.get(orderKey(o))?.shift()
    if (!p) return { ...o, status: 'new', delta: null }
    if (sameNum(o.amountKg, p.amountKg)) return { ...o, status: 'same', delta: null }
    const delta = o.amountKg != null && p.amountKg != null ? o.amountKg - p.amountKg : null
    return { ...o, status: 'changed', delta }
  })
  const left = new Set([...pool.values()].flat())
  return { rows, removed: prev.filter((o) => left.has(o)) }
}

/** Davomiylik qisqa ko'rinishda (matnni i18n beradi): soniya, daqiqa, soat yoki kun. */
export function durationParts(ms: number): { unit: 'sec' | 'min' | 'hour' | 'day'; n: number } {
  const sec = Math.max(0, Math.round(ms / 1000))
  if (sec < 60) return { unit: 'sec', n: sec }
  if (sec < 3600) return { unit: 'min', n: Math.round(sec / 60) }
  if (sec < 48 * 3600) {
    const h = sec / 3600
    return { unit: 'hour', n: h < 10 ? Math.round(h * 10) / 10 : Math.round(h) }
  }
  return { unit: 'day', n: Math.round(sec / 86400) }
}

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const AXIS_STEPS = [5 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY]

/**
 * Vaqt o'qi belgilari: kenglikka sig'adigan eng kichik qadam, mahalliy vaqt bo'yicha tekislangan.
 * Kun almashganda sana, qolganida soat yoziladi.
 */
export function timeAxisTicks(
  t0: number, t1: number, width: number, locale: string, minGap = 90,
): { t: number; label: string }[] {
  if (width <= 0 || t1 <= t0) return []
  const maxTicks = Math.max(2, Math.floor(width / minGap))
  const span = t1 - t0
  const step = AXIS_STEPS.find((s) => span / s <= maxTicks) ?? AXIS_STEPS[AXIS_STEPS.length - 1]
  const tz = new Date(t0).getTimezoneOffset() * MIN
  const first = Math.ceil((t0 - tz) / step) * step + tz
  const dayFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
  const out: { t: number; label: string }[] = []
  let prevDay = ''
  for (let t = first; t <= t1; t += step) {
    const day = new Date(t).toDateString()
    const label = step >= DAY || (day !== prevDay && (prevDay !== '' || span > DAY)) ? dayFmt.format(t) : timeFmt.format(t)
    out.push({ t, label })
    prevDay = day
  }
  return out
}

/** Ijro tezliklari va bitta qadam vaqti (1× da). */
export const PLAY_SPEEDS = [1, 2, 4, 8] as const
export const PLAY_STEP_MS = 1200

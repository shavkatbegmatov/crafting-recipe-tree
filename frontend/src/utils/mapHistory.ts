import type { BotTrackPoint, MapHistory, MapOverview, MapVersion } from '../api/map'
import { TILE, tileKey } from './mapView'

/**
 * Xarita "vaqt mashinasi": server bergan versiyalardan istalgan paytdagi umumiy ko'rinishni,
 * tile versiyasini va bot joyini hisoblash. Hammasi brauzerda — shkalani surish darhol.
 */

type OverviewChunk = MapOverview['chunks'][number]

export interface HistoryIndex {
  /** Tarix yozila boshlagan payt — undan oldin xarita eng erta ma'lum holatida (o'zgarishlar yo'q). */
  since: number
  from: number
  to: number
  /** O'zgarishlar juda ko'p edi — davr boshi kechroqqa surilgan. */
  truncated: boolean
  base: readonly MapVersion[]
  changes: readonly MapVersion[]
  /** Har tile'dagi versiyalar vaqtlari — o'sib boradi, takrorsiz. */
  tileTimes: ReadonlyMap<string, readonly number[]>
}

const chunkId = (v: MapVersion) => v[1] * 65_536 + v[2]
const toChunk = (v: MapVersion): OverviewChunk => [v[1], v[2], v[3], v[4], v[5]]

export function buildHistoryIndex(h: MapHistory): HistoryIndex {
  const tileTimes = new Map<string, number[]>()
  const add = (v: MapVersion) => {
    const key = tileKey(Math.floor(v[1] / TILE), Math.floor(v[2] / TILE))
    const list = tileTimes.get(key)
    if (list) list.push(v[0])
    else tileTimes.set(key, [v[0]])
  }
  h.base.forEach(add)
  h.changes.forEach(add)
  for (const list of tileTimes.values()) {
    list.sort((a, b) => a - b)
    let n = 0
    for (let i = 0; i < list.length; i++) if (i === 0 || list[i] !== list[n - 1]) list[n++] = list[i]
    list.length = n
  }
  return {
    since: Date.parse(h.since), from: Date.parse(h.from), to: Date.parse(h.to), truncated: h.truncated,
    base: h.base, changes: h.changes, tileTimes,
  }
}

/** O'sib boruvchi massivda `t`dan kech bo'lmagan oxirgi element indeksi; yo'q bo'lsa -1. */
export function lastAtOrBefore<T>(items: readonly T[], t: number, time: (item: T) => number): number {
  let lo = 0
  let hi = items.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (time(items[mid]) <= t) {
      found = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return found
}

/** `t` paytidagi umumiy ko'rinish: boshlang'ich holat ustiga shu paytgacha bo'lgan o'zgarishlar. */
export function overviewAt(index: HistoryIndex, t: number): OverviewChunk[] {
  return new OverviewCursor(index).at(t)
}

/**
 * {@link overviewAt}ning tez varianti: vaqt oldinga yursa (o'ynatish, o'ngga surish) faqat yangi
 * o'zgarishlar qo'llanadi, orqaga qaytsa — boshidan hisoblanadi.
 */
export class OverviewCursor {
  private readonly state = new Map<number, OverviewChunk>()
  private pos = 0
  private t = Number.NEGATIVE_INFINITY

  constructor(private readonly index: HistoryIndex) {}

  at(t: number): OverviewChunk[] {
    if (t < this.t || this.t === Number.NEGATIVE_INFINITY) {
      this.state.clear()
      for (const v of this.index.base) this.state.set(chunkId(v), toChunk(v))
      this.pos = 0
    }
    const changes = this.index.changes
    while (this.pos < changes.length && changes[this.pos][0] <= t) {
      const v = changes[this.pos++]
      this.state.set(chunkId(v), toChunk(v))
    }
    this.t = t
    return [...this.state.values()]
  }
}

/**
 * Tile'ning `t` paytidagi versiyasi — shu paytgacha oxirgi o'zgarish vaqti (shu bilan so'raladi
 * va keshlanadi: tile o'zgarmagan oraliqda surish yangi so'rov yubormaydi). Keyin o'zgarmagan
 * bo'lsa — `null`: hozirgi holat bilan bir xil.
 */
export function tileVersionAt(index: HistoryIndex, tx: number, ty: number, t: number): number | null {
  const times = index.tileTimes.get(tileKey(tx, ty))
  if (!times) return null
  const i = lastAtOrBefore(times, t, (x) => x)
  if (i === times.length - 1) return null
  return i < 0 ? index.from : times[i]
}

/** `t`gacha bo'lgan o'zgarishlar soni (davr ichida). */
export function changesUntil(index: HistoryIndex, t: number): number {
  return lastAtOrBefore(index.changes, t, (v) => v[0]) + 1
}

/** `t`dan oldingi / keyingi o'zgarish vaqti (prev/next tugmalari uchun); yo'q bo'lsa — null. */
export function adjacentChange(index: HistoryIndex, t: number, dir: -1 | 1): number | null {
  const ch = index.changes
  if (dir > 0) {
    const i = lastAtOrBefore(ch, t, (v) => v[0]) + 1
    return i < ch.length ? ch[i][0] : null
  }
  const i = lastAtOrBefore(ch, t - 1, (v) => v[0])
  return i >= 0 ? ch[i][0] : null
}

export interface BotAt {
  /** Yo'l `t`gacha; harakat o'rtasida bo'lsa oxiriga taxminiy joy qo'shiladi. */
  points: BotTrackPoint[]
  pos: [number, number] | null
  /** Bot joyi ma'lum bo'lgan oxirgi payt. */
  seenAt: number | null
}

/**
 * Bot `t` paytida: yo'li shu paytgacha, joyi — ikki nuqta orasida bo'lsa chiziqli taxmin.
 * Davr ichida nuqtasi bo'lmasa, lekin oxirgi marta `t`dan oldin ko'ringan bo'lsa — o'sha joyda.
 */
export function botAt(
  points: readonly BotTrackPoint[], t: number,
  last: { at: number | null; pos: [number, number] | null } = { at: null, pos: null },
): BotAt {
  const i = lastAtOrBefore(points, t, (p) => p[0])
  if (i < 0) {
    const idle = last.at != null && last.pos != null && last.at <= t && points.length === 0
    return { points: [], pos: idle ? last.pos : null, seenAt: idle ? last.at : null }
  }
  const p = points[i]
  const out = points.slice(0, i + 1)
  const next = points[i + 1]
  if (next && next[3] !== 1 && next[0] > p[0] && t > p[0]) {
    const k = (t - p[0]) / (next[0] - p[0])
    const pos: [number, number] = [p[1] + (next[1] - p[1]) * k, p[2] + (next[2] - p[2]) * k]
    out.push([t, pos[0], pos[1], 0])
    return { points: out, pos, seenAt: t }
  }
  return { points: out, pos: [p[1], p[2]], seenAt: p[0] }
}

export interface ChangeBin {
  x: number
  count: number
}

/** Xarita o'zgarishlarini piksel ustunlariga yig'ish (shkala uchun). */
export function binChanges(
  changes: readonly MapVersion[], t0: number, t1: number, width: number, binPx = 3,
): ChangeBin[] {
  if (width <= 0 || t1 <= t0) return []
  const bins = new Map<number, number>()
  const span = t1 - t0
  for (const v of changes) {
    if (v[0] < t0 || v[0] > t1) continue
    const x = Math.min(width - binPx, Math.floor(((v[0] - t0) / span) * width / binPx) * binPx)
    bins.set(x, (bins.get(x) ?? 0) + 1)
  }
  return [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([x, count]) => ({ x, count }))
}

/**
 * Bot harakatlangan oraliqlar piksellarda: ketma-ket nuqtalar orasi `gapMs`dan oshsa yoki yangi
 * bo'lak boshlansa — yangi oraliq.
 */
export function activityRanges(
  points: readonly BotTrackPoint[], t0: number, t1: number, width: number, gapMs: number,
): [number, number][] {
  if (width <= 0 || t1 <= t0) return []
  const x = (t: number) => ((Math.min(t1, Math.max(t0, t)) - t0) / (t1 - t0)) * width
  const out: [number, number][] = []
  let start: number | null = null
  let prev: number | null = null
  for (const p of points) {
    if (p[0] < t0 || p[0] > t1) continue
    if (start == null || prev == null || p[3] === 1 || p[0] - prev > gapMs) {
      if (start != null && prev != null) out.push([x(start), Math.max(x(prev), x(start) + 1)])
      start = p[0]
    }
    prev = p[0]
  }
  if (start != null && prev != null) out.push([x(start), Math.max(x(prev), x(start) + 1)])
  return out
}

/** O'ynatish: butun davr 1× tezlikda shuncha vaqtda o'tadi. */
export const PLAY_DURATION_MS = 60_000

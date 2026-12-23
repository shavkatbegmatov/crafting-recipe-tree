import { CHUNK } from './mapCells'

/** Xarita ko'rinishi: ekran markazidagi dunyo hujayrasi va masshtab (piksel / hujayra). */
export interface MapView {
  x: number
  y: number
  s: number
}

export const MIN_SCALE = 0.004
export const MAX_SCALE = 24
/** Shu masshtabdan boshlab hujayralar (chunk ma'lumoti) yuklanadi — undan pastda faqat overview. */
export const DETAIL_SCALE = 0.75
/** Shu masshtablar orasida jins ranglari asta-sekin yorqinlashadi (`nearLevel`). */
const NEAR_FROM = 2
const NEAR_FULL = 6
const NEAR_STEPS = 4
/** Bitta so'rovdagi chunk kvadrati tomoni: 16 × 16 = 256 chunk (backend chegarasi 400). */
export const TILE = 16
/** Bir vaqtda yuklanadigan tile'lar chegarasi. */
export const MAX_TILES = 36

export function clampScale(s: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))
}

/**
 * Yaqindan ko'rinish darajasi 0…1 (`PaintOptions.near`). Pog'onali: tile rasmlari har masshtabda emas,
 * faqat pog'ona almashganda qayta chiziladi.
 */
export function nearLevel(s: number): number {
  const t = Math.log(s / NEAR_FROM) / Math.log(NEAR_FULL / NEAR_FROM)
  return Math.round(Math.min(1, Math.max(0, t)) * NEAR_STEPS) / NEAR_STEPS
}

/**
 * Masshtab chizg'ichi: ekranda 130 px dan oshmaydigan eng katta "yumaloq" hujayra soni (1·2·5 × 10ⁿ).
 * `MAX_SCALE` da ham kamida 5 — ruscha "клеток" shakli doim to'g'ri.
 */
export function scaleBar(s: number): { n: number; px: number } {
  const pow = 10 ** Math.floor(Math.log10(110 / s))
  let n = pow
  for (const m of [1, 2, 5, 10]) if (m * pow * s <= 130) n = m * pow
  return { n, px: n * s }
}

export function screenToWorld(v: MapView, sx: number, sy: number, w: number, h: number): [number, number] {
  return [v.x + (sx - w / 2) / v.s, v.y + (sy - h / 2) / v.s]
}

/** Ekrandagi `(sx, sy)` nuqta ostidagi joy qimirlamasdan masshtabni `factor` marta o'zgartiradi. */
export function zoomAt(v: MapView, factor: number, sx: number, sy: number, w: number, h: number): MapView {
  const s = clampScale(v.s * factor)
  const [wx, wy] = screenToWorld(v, sx, sy, w, h)
  return { x: wx - (sx - w / 2) / s, y: wy - (sy - h / 2) / s, s }
}

/** Chunk koordinatalaridagi to'rtburchak (chegaralar kiradi). */
export interface ChunkBounds {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** To'rtburchak ekranga sig'adigan ko'rinish. */
export function fitBounds(b: ChunkBounds, w: number, h: number): MapView {
  const cw = (b.x1 - b.x0 + 1) * CHUNK
  const ch = (b.y1 - b.y0 + 1) * CHUNK
  return {
    x: b.x0 * CHUNK + cw / 2,
    y: b.y0 * CHUNK + ch / 2,
    s: clampScale(Math.min(w / cw, h / ch) * 0.92),
  }
}

function boundsOf(chunks: readonly (readonly number[])[]): ChunkBounds | null {
  if (!chunks.length) return null
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const c of chunks) {
    if (c[0] < b.x0) b.x0 = c[0]
    if (c[0] > b.x1) b.x1 = c[0]
    if (c[1] < b.y0) b.y0 = c[1]
    if (c[1] > b.y1) b.y1 = c[1]
  }
  return b
}

/** Barcha chunk'lar ekranga sig'adigan ko'rinish. */
export function fitView(chunks: readonly (readonly number[])[], w: number, h: number): MapView | null {
  const b = boundsOf(chunks)
  return b && w > 0 && h > 0 ? fitBounds(b, w, h) : null
}

/** Bir-biriga yaqin chunk'lar guruhi (masalan botlar yurgan hudud yoki boshqa baza atrofi). */
export interface MapCluster extends ChunkBounds {
  count: number
}

/**
 * Chunk'larni hududlarga ajratadi: tile'lar (16 × 16 chunk) qo'shni bo'lsa (diagonal ham) — bitta
 * hudud. Kattasi birinchi.
 */
export function mapClusters(chunks: readonly (readonly number[])[]): MapCluster[] {
  const tiles = new Map<string, MapCluster & { tx: number; ty: number }>()
  for (const c of chunks) {
    const tx = Math.floor(c[0] / TILE)
    const ty = Math.floor(c[1] / TILE)
    const k = tileKey(tx, ty)
    const t = tiles.get(k)
    if (!t) {
      tiles.set(k, { tx, ty, x0: c[0], y0: c[1], x1: c[0], y1: c[1], count: 1 })
    } else {
      t.count++
      t.x0 = Math.min(t.x0, c[0])
      t.y0 = Math.min(t.y0, c[1])
      t.x1 = Math.max(t.x1, c[0])
      t.y1 = Math.max(t.y1, c[1])
    }
  }
  const seen = new Set<string>()
  const out: MapCluster[] = []
  for (const [start, first] of tiles) {
    if (seen.has(start)) continue
    seen.add(start)
    const cl: MapCluster = { x0: first.x0, y0: first.y0, x1: first.x1, y1: first.y1, count: 0 }
    const stack = [first]
    while (stack.length) {
      const t = stack.pop()!
      cl.count += t.count
      cl.x0 = Math.min(cl.x0, t.x0)
      cl.y0 = Math.min(cl.y0, t.y0)
      cl.x1 = Math.max(cl.x1, t.x1)
      cl.y1 = Math.max(cl.y1, t.y1)
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const k = tileKey(t.tx + dx, t.ty + dy)
          const n = tiles.get(k)
          if (n && !seen.has(k)) {
            seen.add(k)
            stack.push(n)
          }
        }
      }
    }
    out.push(cl)
  }
  return out.sort((a, b) => b.count - a.count)
}

export const tileKey = (tx: number, ty: number) => `${tx},${ty}`

/** Chunk'lar mavjud bo'lgan tile'lar to'plami (bo'sh hududga so'rov yubormaslik uchun). */
export function occupiedTiles(chunks: readonly (readonly number[])[]): Set<string> {
  const out = new Set<string>()
  for (const c of chunks) out.add(tileKey(Math.floor(c[0] / TILE), Math.floor(c[1] / TILE)))
  return out
}

/** Ekranda ko'rinadigan va chunk'i bor tile'lar — markazga yaqinlari birinchi, ko'pi bilan `max` ta. */
export function visibleTiles(
  v: MapView, w: number, h: number, occupied: ReadonlySet<string>, max = MAX_TILES,
): [number, number][] {
  const span = TILE * CHUNK
  const left = v.x - w / 2 / v.s
  const top = v.y - h / 2 / v.s
  const tx0 = Math.floor(left / span)
  const ty0 = Math.floor(top / span)
  const tx1 = Math.floor((left + w / v.s) / span)
  const ty1 = Math.floor((top + h / v.s) / span)
  const out: [number, number, number][] = []
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!occupied.has(tileKey(tx, ty))) continue
      const dx = (tx + 0.5) * span - v.x
      const dy = (ty + 0.5) * span - v.y
      out.push([tx, ty, dx * dx + dy * dy])
    }
  }
  out.sort((a, b) => a[2] - b[2])
  return out.slice(0, max).map(([tx, ty]) => [tx, ty])
}

/** URL'dagi `x`, `y`, `z` (masshtab) dan ko'rinish; noto'g'ri bo'lsa `null`. */
export function parseView(x: string | null, y: string | null, z: string | null): MapView | null {
  if (x == null || y == null || z == null) return null
  const v = { x: Number(x), y: Number(y), s: Number(z) }
  if (![v.x, v.y, v.s].every(Number.isFinite) || v.s <= 0) return null
  return { ...v, s: clampScale(v.s) }
}

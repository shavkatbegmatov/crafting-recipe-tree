import { CELL_GROUPS, CHUNK, codesMask, isSpace } from './mapCells'
import { SATELLITES, satelliteAt, type Satellite } from './mapSatellites'
import type { ChunkBounds } from './mapView'

/** Qazish uchun qiziqarli jinslar ("Постройка"dan tashqari barcha legenda guruhlari). */
export const ROCK_GROUPS = CELL_GROUPS.filter((g) => g.key !== 'structure')

export type CompassDir = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export const COMPASS_ARROW: Record<CompassDir, string> = {
  N: '↑',
  NE: '↗',
  E: '→',
  SE: '↘',
  S: '↓',
  SW: '↙',
  W: '←',
  NW: '↖',
}

export type DepositSort = 'nearest' | 'richest'

export interface DepositSearchOptions {
  /** Qidirilayotgan jins kodlari (bitta guruhdan). */
  rockCodes: readonly number[]
  /** Yo'ldosh id'si bo'yicha cheklash; null — butun xarita. */
  satelliteId?: string | null
  /** Qazilmagan joylar: chunk'ning bo'sh qismi `maxHollow` % dan oshmasin. */
  unminedOnly?: boolean
  maxHollow?: number
  /** Kamida nechta qo'shni chunkdan iborat klasterlar. */
  minChunks?: number
  /** Boshlang'ich nuqta — dunyo hujayrasida (masalan bot joyi). */
  origin?: readonly [number, number] | null
  sort?: DepositSort
  limit?: number
}

export interface DepositCluster {
  id: string
  /** Eng yaqin (yoki markaziy) chunkning o'rtasidagi dunyo hujayrasi `[x, y]`. */
  target: [number, number]
  /** Detal masshtabida ko'rsatish uchun nishon atrofidagi chunk chegaralari. */
  bounds: ChunkBounds
  chunks: number
  richChunks: number
  /** Klasterdagi bo'sh joy (tunnel, g'or) o'rtacha ulushi, %. */
  avgHollow: number
  /** Boshlang'ich nuqtadan hujayralardagi masofa (origin bo'lmasa null). */
  distance: number | null
  direction: CompassDir | null
  satellite: Satellite | null
}

export interface DepositSearchResult {
  deposits: DepositCluster[]
  /** True: dominant jins bo'yicha boy o'zaklar topildi; false: kamyob jins, rocks maskasiga tushildi. */
  dominantMode: boolean
  /** Filtrsiz (unminedOnly / minChunks hisobga olinmasdan) shu hududda mos klasterlar bormi. */
  totalCandidates: number
}

const DIRS: readonly CompassDir[] = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
const DEFAULT_MAX_HOLLOW = 50
const KEY_BIAS = 1_000_000
const KEY_STRIDE = 2_000_000

function chunkKey(cx: number, cy: number): number {
  return (cx + KEY_BIAS) * KEY_STRIDE + (cy + KEY_BIAS)
}

/** Dunyo koordinatasida Y pastga o'sadi (`dy < 0` → Shimol `N`, `dy > 0` → Janub `S`). */
export function compassDirection(x0: number, y0: number, x1: number, y1: number): CompassDir {
  const dx = x1 - x0
  const dy = y1 - y0
  if (dx === 0 && dy === 0) return 'N'
  const idx = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8
  return DIRS[idx]
}

function inSatellite(cx: number, cy: number, sat: Satellite): boolean {
  return cx >= sat.x && cx < sat.x + sat.w && cy >= sat.y && cy < sat.y + sat.h
}

function clusterChunks(
  chunks: readonly (readonly [number, number, number, number, number])[],
  origin: readonly [number, number] | null,
  dominantMode: boolean,
): DepositCluster[] {
  const byKey = new Map<number, readonly [number, number, number, number, number]>()
  for (const c of chunks) byKey.set(chunkKey(c[0], c[1]), c)

  const visited = new Set<number>()
  const out: DepositCluster[] = []

  for (const start of chunks) {
    const sk = chunkKey(start[0], start[1])
    if (visited.has(sk)) continue
    visited.add(sk)

    const queue = [start]
    let minX = start[0]
    let maxX = start[0]
    let minY = start[1]
    let maxY = start[1]
    let hollowSum = 0

    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head]
      const [cx, cy] = cur
      if (cx < minX) minX = cx
      if (cx > maxX) maxX = cx
      if (cy < minY) minY = cy
      if (cy > maxY) maxY = cy
      hollowSum += cur[3]

      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        const nk = chunkKey(nx, ny)
        if (visited.has(nk)) continue
        const neighbor = byKey.get(nk)
        if (!neighbor) continue
        visited.add(nk)
        queue.push(neighbor)
      }
    }

    const refX = origin ? origin[0] : ((minX + maxX + 1) / 2) * CHUNK
    const refY = origin ? origin[1] : ((minY + maxY + 1) / 2) * CHUNK
    let best = queue[0]
    let bestDistSq = Infinity
    for (const c of queue) {
      const wx = c[0] * CHUNK + CHUNK / 2
      const wy = c[1] * CHUNK + CHUNK / 2
      const d2 = (wx - refX) ** 2 + (wy - refY) ** 2
      if (d2 < bestDistSq) {
        bestDistSq = d2
        best = c
      }
    }

    const [tcx, tcy] = best
    const tx = Math.round(tcx * CHUNK + CHUNK / 2)
    const ty = Math.round(tcy * CHUNK + CHUNK / 2)
    const distance = origin ? Math.round(Math.hypot(tx - origin[0], ty - origin[1])) : null
    const direction = origin ? compassDirection(origin[0], origin[1], tx, ty) : null

    out.push({
      id: `${tcx},${tcy}`,
      target: [tx, ty],
      bounds: {
        x0: Math.min(tcx - 2, Math.max(minX, tcx - 3)),
        y0: Math.min(tcy - 2, Math.max(minY, tcy - 3)),
        x1: Math.max(tcx + 2, Math.min(maxX, tcx + 3)),
        y1: Math.max(tcy + 2, Math.min(maxY, tcy + 3)),
      },
      chunks: queue.length,
      richChunks: dominantMode ? queue.length : 0,
      avgHollow: Math.round(hollowSum / queue.length),
      distance,
      direction,
      satellite: satelliteAt(tcx, tcy),
    })
  }

  return out
}

/**
 * `MapOverview` chunklaridan eng yaqin yoki eng yirik boy ruda konlarini topadi.
 * Ko'p uchraydigan jinslarda yarim xarita qo'shilib ketmasligi uchun avval dominant o'zaklar
 * (`dominant` kodi mos) qidiriladi; bunday chunk topilmasa — `rocks` bit maskasiga tushiladi.
 */
export function findDeposits(
  chunks: readonly (readonly [number, number, number, number, number])[],
  opts: DepositSearchOptions,
): DepositSearchResult {
  if (!opts.rockCodes.length || !chunks.length) {
    return { deposits: [], dominantMode: true, totalCandidates: 0 }
  }

  const codeSet = new Set(opts.rockCodes)
  const mask = codesMask(opts.rockCodes)
  const sat = opts.satelliteId ? SATELLITES.find((s) => s.id === opts.satelliteId) ?? null : null
  const scoped = chunks.filter((c) => !isSpace(c[2]) && (!sat || inSatellite(c[0], c[1], sat)))

  const dominantAll = scoped.filter((c) => codeSet.has(c[2]))
  const dominantMode = dominantAll.length > 0
  const matchingAll = dominantMode
    ? dominantAll
    : mask !== 0
      ? scoped.filter((c) => (c[4] & mask) !== 0)
      : []

  if (matchingAll.length === 0) {
    return { deposits: [], dominantMode, totalCandidates: 0 }
  }

  const maxHollow = opts.maxHollow ?? DEFAULT_MAX_HOLLOW
  const unmined = opts.unminedOnly ? matchingAll.filter((c) => c[3] <= maxHollow) : matchingAll

  const origin = opts.origin ?? null
  const allClusters = clusterChunks(unmined, origin, dominantMode)
  const minChunks = Math.max(1, opts.minChunks ?? 1)
  const filtered = allClusters.filter((cl) => cl.chunks >= minChunks)

  const sort = opts.sort ?? 'nearest'
  filtered.sort((a, b) => {
    if (sort === 'nearest' && origin) {
      return (
        (a.distance ?? 0) - (b.distance ?? 0)
        || b.chunks - a.chunks
        || a.avgHollow - b.avgHollow
      )
    }
    return (
      b.chunks - a.chunks
      || a.avgHollow - b.avgHollow
      || (a.distance ?? 0) - (b.distance ?? 0)
    )
  })

  return {
    deposits: filtered.slice(0, opts.limit ?? 12),
    dominantMode,
    totalCandidates: matchingAll.length,
  }
}

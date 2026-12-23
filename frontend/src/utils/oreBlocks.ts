import type { OreBlocks } from '../api/map'
import { CHUNK } from './mapCells'
import { compassDirection, type CompassDir } from './mapDeposits'
import { ROCK_DEPOSITS } from './mapDepositInfo'
import type { CellRect } from './mapMarks'
import { satelliteAtCell, type Satellite } from './mapSatellites'
import type { TileShape } from './mapTiling'
import type { ChunkBounds } from './mapView'

/** O'z bloki bor ruda: qaysi jinsning qaysi shaklidan chiqadi. */
export interface BlockOre {
  oreCode: string
  rockKey: string
  rockCode: number
  shape: TileShape
  kindKey: string
}

/** Faqat ma'lum shakldagi blokdan chiqadigan rudalar (asosiysi jinsning hamma blokidan chiqadi — kirmaydi). */
export const BLOCK_ORES: readonly BlockOre[] = ROCK_DEPOSITS.flatMap((r) => r.formations
  .filter((f) => f.oreCode !== r.mainOre)
  .map((f) => ({ oreCode: f.oreCode, rockKey: r.key, rockCode: r.code, shape: f.shape, kindKey: f.kindKey })))

/** Topilgan butun blok. */
export interface OreBlock {
  id: string
  rect: CellRect
  /** Blok ichidagi hujayra — nishon va nusxalash uchun butun koordinata. */
  target: [number, number]
  /** Botdan masofa (hujayra); boshlang'ich nuqta bo'lmasa — `null`. */
  distance: number | null
  direction: CompassDir | null
  satellite: Satellite | null
  /** Shu joy oxirgi marta ko'rilgan vaqt (unix ms). */
  capturedAt: number
}

/** Server javobi → ro'yxat, `origin` ga eng yaqinidan (bot so'rovdan keyin siljigan bo'lishi mumkin). */
export function toOreBlocks(data: OreBlocks | undefined, origin: readonly [number, number] | null): OreBlock[] {
  const out = (data?.blocks ?? []).map(([x, y, w, h, capturedAt]): OreBlock => {
    const target: [number, number] = [x + (w >> 1), y + (h >> 1)]
    return {
      id: `block:${x},${y}`,
      rect: { x, y, w, h },
      target,
      distance: origin ? Math.round(Math.hypot(target[0] - origin[0], target[1] - origin[1])) : null,
      direction: origin ? compassDirection(origin[0], origin[1], target[0], target[1]) : null,
      satellite: satelliteAtCell(x, y),
      capturedAt,
    }
  })
  return origin ? out.sort((a, b) => a.distance! - b.distance!) : out
}

/** Blok atrofi — xarita unga yaqinlashadigan hudud (chunk'larda). */
export function oreBlockBounds(b: OreBlock): ChunkBounds {
  const cx = Math.floor(b.target[0] / CHUNK)
  const cy = Math.floor(b.target[1] / CHUNK)
  return { x0: cx - 1, y0: cy - 1, x1: cx + 1, y1: cy + 1 }
}

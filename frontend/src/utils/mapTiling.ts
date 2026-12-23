import { decodeBase64 } from './mapCells'
import { TILING_DATA } from './mapTilingData'

/** Jins bloki shakli (o'yindagi `TileShape`). */
export type TileShape = '1x1' | '2x1' | '2x2' | '3x2' | '4x3'

/** Blok: shakli, boshi (yuqori-chap hujayra, dunyo koordinatasi) va o'lchami. */
export interface RockTile {
  shape: TileShape
  x: number
  y: number
  w: number
  h: number
}

/** Hujayradagi old qatlam kodi; `null` — chunk yuklanmagan yoki yo'q. */
export type CellAt = (x: number, y: number) => number | null | undefined

/** Namuna tomoni: joylashuv har 128 hujayrada takrorlanadi. */
const PERIOD = 128
const AREA = PERIOD * PERIOD
/** Tekshirish tartibi — o'yindagidek, kattasidan. */
const KINDS: readonly { shape: TileShape; long: number; short: number }[] = [
  { shape: '4x3', long: 4, short: 3 },
  { shape: '3x2', long: 3, short: 2 },
  { shape: '2x2', long: 2, short: 2 },
  { shape: '2x1', long: 2, short: 1 },
]

/**
 * Har o'lcham uchun: hujayra → uni qoplaydigan blok (0 — yo'q). Qiymat:
 * `1 + dx + dy·4 + w·16 + h·128`, `dx`, `dy` — hujayraning blok boshidan siljishi.
 */
let luts: Uint16Array[] | null = null
export function tilingLuts(): Uint16Array[] {
  if (luts) return luts
  const data = decodeBase64(TILING_DATA)
  const bit = (at: number, i: number) => (data[at + (i >> 3)] >> (i & 7)) & 1
  let at = 0
  luts = KINDS.map(({ long, short }) => {
    const lut = new Uint16Array(AREA)
    const orient = at + AREA / 8
    let n = 0
    for (let i = 0; i < AREA; i++) {
      if (!bit(at, i)) continue
      const wide = long === short || bit(orient, n) === 1
      n++
      const w = wide ? long : short
      const h = wide ? short : long
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          const x = ((i & 127) + dx) % PERIOD
          const y = ((i >> 7) + dy) % PERIOD
          lut[y * PERIOD + x] = 1 + dx + dy * 4 + w * 16 + h * 128
        }
      }
    }
    at = orient + (long === short ? 0 : Math.ceil(n / 8))
    return lut
  })
  return luts
}

/**
 * `(x, y)` hujayrasi qaysi blokka kiradi — o'yindagi `resolveTileShape` bilan bir xil. Bloklar joyi
 * oldindan belgilangan: 4×3, 3×2, 2×2, 2×1 tartibida shu hujayrani qoplaydigan blok olinadi va
 * uning **hamma** hujayrasida hozir shu jins turgan bo'lsa — o'sha blok. Bittasi qazib olinsa, qolgani
 * maydaroq bloklarga bo'linadi. `shapes` — shu jinsda uchraydigan shakllar.
 */
export function resolveTile(cellAt: CellAt, x: number, y: number, shapes: ReadonlySet<TileShape>): RockTile {
  const code = cellAt(x, y)
  const tables = tilingLuts()
  for (let k = 0; k < KINDS.length; k++) {
    const { shape } = KINDS[k]
    if (!shapes.has(shape)) continue
    const v = tables[k][(y & 127) * PERIOD + (x & 127)]
    if (!v) continue
    const offset = (v & 15) - 1
    const tile = { shape, x: x - (offset & 3), y: y - (offset >> 2), w: (v >> 4) & 7, h: v >> 7 }
    if (filled(cellAt, tile, code)) return tile
  }
  return { shape: '1x1', x, y, w: 1, h: 1 }
}

function filled(cellAt: CellAt, t: RockTile, code: number | null | undefined): boolean {
  for (let dy = 0; dy < t.h; dy++) {
    for (let dx = 0; dx < t.w; dx++) if (cellAt(t.x + dx, t.y + dy) !== code) return false
  }
  return true
}

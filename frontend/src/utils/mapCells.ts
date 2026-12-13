/**
 * O'yin xaritasi hujayralari: kodlar = o'yindagi `Cell` enum tartibi (global-metadata.dat).
 * Bu yerda — ranglar, nomlar (i18n kaliti `map.cell.<key>`), base64 dekodlash va chunk'ni
 * piksellarga chizish.
 */

export const CHUNK = 32
export const CELLS = CHUNK * CHUNK
/** `visible` qatlamida: hali ochilmagan hujayra. */
export const UNEXPLORED = 1
/** `visible` qatlamida: bo'sh fazo. */
export const HIDDEN_EMPTY = 7
/** `terrain` qatlamida fazo (BackBurning). */
export const SPACE = 11
/** Overview'dagi `rocks` maskasi: bit = kod - MASK_FIRST. */
export const MASK_FIRST = 14

export type Rgb = readonly [number, number, number]

export const BACKGROUND: Rgb = [11, 11, 16]
export const SPACE_COLOR: Rgb = [35, 18, 10]
const FOG: Rgb = [20, 20, 27]

/** Legenda yozuvi: bir yoki bir nechta kod (masalan qurilmalar) bitta nom va rang ostida. */
export interface CellGroup {
  key: string
  codes: number[]
  color: Rgb
}

/** Legendadagi tartib: avval jinslar (o'yindagi tartibda), keyin qolganlari. */
export const CELL_GROUPS: CellGroup[] = [
  { key: 'regolith', codes: [16], color: [205, 200, 95] },
  { key: 'chondrite', codes: [17], color: [150, 110, 80] },
  { key: 'breccia', codes: [18], color: [165, 115, 205] },
  { key: 'sinterCrust', codes: [19], color: [225, 85, 85] },
  { key: 'sulfideRock', codes: [20], color: [235, 195, 35] },
  { key: 'metallicRock', codes: [21], color: [165, 175, 195] },
  { key: 'phosphateRock', codes: [22], color: [85, 200, 115] },
  { key: 'denseOre', codes: [23], color: [245, 135, 35] },
  { key: 'silicateRock', codes: [24], color: [240, 240, 240] },
  { key: 'consolidatedRock', codes: [25], color: [115, 115, 135] },
  { key: 'waterIce', codes: [26], color: [75, 150, 240] },
  { key: 'carbonaceousRock', codes: [27], color: [85, 70, 70] },
  { key: 'cryoIce', codes: [28], color: [120, 235, 235] },
  { key: 'pressurizedIce', codes: [29], color: [50, 80, 200] },
  { key: 'reactiveSulfide', codes: [30], color: [190, 240, 60] },
  { key: 'tectonicMass', codes: [14], color: [120, 85, 60] },
  { key: 'metallicCrust', codes: [15], color: [110, 125, 145] },
  { key: 'protofluid', codes: [44], color: [40, 200, 170] },
  { key: 'structure', codes: [31, 32, 33, 34, 35, 36, 37, 38, 39, 40], color: [255, 0, 255] },
]

/** Legendada yo'q, lekin hover'da nomi kerak bo'ladigan kodlar. */
const OTHER: CellGroup[] = [
  { key: 'road', codes: [12], color: [150, 150, 150] },
  { key: 'fedRoad', codes: [13], color: [190, 190, 200] },
  { key: 'space', codes: [7, 10, 11, 43], color: SPACE_COLOR },
  { key: 'hole', codes: [8, 9, 41, 42], color: [6, 6, 8] },
  { key: 'service', codes: [2, 3, 4, 5], color: [90, 90, 90] },
]

const BY_CODE = new Map<number, CellGroup>()
for (const g of [...CELL_GROUPS, ...OTHER]) for (const c of g.codes) BY_CODE.set(c, g)

/** i18n kaliti qo'shimchasi: `map.cell.<key>`. Noma'lum kodlar — `unknown`. */
export function cellKey(code: number): string {
  return BY_CODE.get(code)?.key ?? 'unknown'
}

/** Hujayra rangi; `null` — chizilmaydi (noma'lum / tuman). */
export function cellColor(code: number): Rgb | null {
  return BY_CODE.get(code)?.color ?? null
}

export function isSpace(code: number): boolean {
  return code === SPACE || code === HIDDEN_EMPTY || code === 10 || code === 43
}

/** O'yinchi bu hujayrani ko'rganmi (`visible` qatlami bo'yicha). */
export function isExplored(visible: number): boolean {
  return visible !== UNEXPLORED && visible !== HIDDEN_EMPTY
}

/** Eng aniq ma'lum qiymat: ochilgan bo'lsa o'yinchi ko'rgani, aks holda geologiya (backend bilan bir xil). */
export function knownCell(terrain: number, visible: number): number {
  return isExplored(visible) ? visible : terrain
}

/** Kodlar ro'yxatidan overview `rocks` maskasi. */
export function codesMask(codes: Iterable<number>): number {
  let m = 0
  for (const c of codes) if (c >= MASK_FIRST && c <= MASK_FIRST + 30) m |= 1 << (c - MASK_FIRST)
  return m
}

/** Maskadagi kodlar (o'sish tartibida). */
export function maskCodes(mask: number): number[] {
  const out: number[] = []
  for (let b = 0; b <= 30; b++) if (mask & (1 << b)) out.push(MASK_FIRST + b)
  return out
}

export function decodeBase64(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export type MapMode = 'geology' | 'explored'

export interface PaintOptions {
  mode: MapMode
  /** Ajratib ko'rsatilgan kodlar; bo'sh bo'lsa — hammasi odatdagidek. */
  highlight: ReadonlySet<number>
  /**
   * Relyef: hujayralarga yengil tekstura, ochiq joy (tunnel, fazo) chegarasida jinsning yuqori/chap
   * qirrasi yorug', pastki/o'ng qirrasi soyada — o'yindagidek hajm seziladi. Ranglar (legenda) o'sha.
   */
  relief?: boolean
}

/** Ochiq joy: fazo va teshiklar — relyefda jins qirrasi shu bilan chegaralanadi. */
function isOpen(code: number): boolean {
  return isSpace(code) || code === 8 || code === 9 || code === 41 || code === 42
}

const LIT = 1.22
const SHADE = 0.68
const CAST = 0.72
const GRAIN = 0.1

/** Hujayra uchun barqaror shovqin 0..1 (koordinatadan; har chizishda bir xil). */
function grain(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) & 255) / 255
}

function mix(c: Rgb, to: Rgb, k: number): [number, number, number] {
  return [c[0] + (to[0] - c[0]) * k, c[1] + (to[1] - c[1]) * k, c[2] + (to[2] - c[2]) * k]
}

/** Ajratilmagan hujayra: kulrang va xira — ajratilganlari ko'zga tashlansin. */
function muted(c: Rgb): [number, number, number] {
  const l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * 0.22 + 14
  return [l, l, l + 3]
}

/**
 * Bitta hujayraning chizish rangi (RGBA uchun RGB + ko'rinadimi).
 * Geologiya rejimida ochilmagan hujayralar biroz xira, "ochilgan joylar" rejimida — tuman.
 */
export function paintColor(terrain: number, visible: number, opts: PaintOptions): Rgb | null {
  const explored = isExplored(visible)
  const code = explored ? visible : terrain
  if (isSpace(code)) return opts.highlight.size ? BACKGROUND : SPACE_COLOR
  const base = cellColor(code)
  if (!base) return null
  if (opts.highlight.size) {
    return opts.highlight.has(code) ? base : muted(base)
  }
  if (explored) return base
  return opts.mode === 'explored' ? FOG : mix(base, BACKGROUND, 0.35)
}

/**
 * Chunk'ni RGBA buferga chizadi: `(ox, oy)` — chunk'ning chap-yuqori pikseli, `stride` — qator kengligi
 * (piksel). Chizilmaydigan hujayralar shaffof qoladi.
 */
export function paintChunk(
  out: Uint8ClampedArray, stride: number, ox: number, oy: number,
  terrain: Uint8Array, visible: Uint8Array, opts: PaintOptions,
): void {
  let open: Uint8Array | null = null
  if (opts.relief) {
    open = new Uint8Array(CELLS)
    for (let i = 0; i < CELLS; i++) open[i] = isOpen(knownCell(terrain[i], visible[i])) ? 1 : 0
  }
  for (let i = 0; i < CELLS; i++) {
    const c = paintColor(terrain[i], visible[i], opts)
    if (!c) continue
    const cx = i & 31
    const cy = i >> 5
    let k = 1
    if (open) {
      k = 1 - GRAIN / 2 + grain(ox + cx, oy + cy) * GRAIN
      // chunk chetidagi qo'shnisi noma'lum — u tomonda qirra chizilmaydi
      const up = cy > 0 ? open[i - CHUNK] : open[i]
      const left = cx > 0 ? open[i - 1] : open[i]
      const down = cy < CHUNK - 1 ? open[i + CHUNK] : open[i]
      const right = cx < CHUNK - 1 ? open[i + 1] : open[i]
      if (!open[i]) {
        if (up || left) k *= LIT
        else if (down || right) k *= SHADE
      } else if (!up || !left) {
        k *= CAST // jins qirrasi tagida soya
      }
    }
    const p = ((oy + cy) * stride + ox + cx) * 4
    out[p] = Math.min(255, c[0] * k)
    out[p + 1] = Math.min(255, c[1] * k)
    out[p + 2] = Math.min(255, c[2] * k)
    out[p + 3] = 255
  }
}

/** Uzoqdan ko'rinishda bitta chunk rangi: asosiy jins, ochilganlik va ajratish hisobga olinadi. */
export function overviewColor(
  dominant: number, explored: number, rocks: number, opts: PaintOptions, highlightMask: number,
): Rgb {
  if (highlightMask) {
    const hit = rocks & highlightMask
    if (!hit) return isSpace(dominant) ? BACKGROUND : muted(cellColor(dominant) ?? FOG)
    // chunk'da ajratilgan jins bor — eng birinchisining rangida
    const code = MASK_FIRST + Math.log2(hit & -hit)
    return cellColor(code) ?? FOG
  }
  if (isSpace(dominant)) return SPACE_COLOR
  const base = cellColor(dominant) ?? FOG
  if (opts.mode === 'explored') return mix(base, FOG, 1 - Math.min(100, explored) / 100)
  return mix(base, BACKGROUND, 0.35 * (1 - Math.min(100, explored) / 100))
}

export function rgbCss(c: Rgb): string {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
}

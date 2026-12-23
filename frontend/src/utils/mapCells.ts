/**
 * O'yin xaritasi hujayralari: kodlar = o'yindagi `Cell` enum qiymatlari (global-metadata.dat; o'yin
 * qoidalaridagi `cellToMainOre` ham shuni tasdiqlaydi: 22 → MeteoricIron, 25 → Alumite, 27 → Water).
 * Bu yerda — ranglar, nomlar (i18n kaliti `map.cell.<key>`), base64 dekodlash va chunk'ni
 * piksellarga chizish.
 */

export const CHUNK = 32
export const CELLS = CHUNK * CHUNK
/** `visible` qatlamida: bo'sh hujayra (tunnel, g'or) — o'yinda `terrain` jinsining qorong'i tubi ko'rinadi. */
export const EMPTY = 1
/** `visible` qatlamida: qorong'ilik (hali ko'rilmagan joy). */
export const DARKNESS = 7
/** `terrain` qatlamida jinssiz fon (Back). */
export const SPACE = 11
/** Overview'dagi `rocks` maskasi: bit = kod - MASK_FIRST. */
export const MASK_FIRST = 15

export type Rgb = readonly [number, number, number]

export const BACKGROUND: Rgb = [11, 11, 16]
export const SPACE_COLOR: Rgb = [38, 35, 32]
const FOG: Rgb = [20, 20, 27]

/** Legenda yozuvi: bir yoki bir nechta kod (masalan qurilmalar) bitta nom va rang ostida. */
export interface CellGroup {
  key: string
  codes: number[]
  color: Rgb
  /** Yaqindan ko'rinishdagi yorqin rang, skrinshotda o'lchangan bo'lsa (aks holda `nearColor` hisoblaydi). */
  near?: Rgb
}

/**
 * Legendadagi tartib: avval jinslar (o'yindagi tartibda), keyin qolganlari.
 * <p>
 * Ranglar o'yindagidek. "o'lchangan" — o'yin skrinshotida shu hujayralarning o'rtacha rangi,
 * `near` — o'sha teksturaning yorug' qismi (70–95-protsentil); qolganlari — o'yinning o'z `cellColors` rangi, yaqin ko'rinish yorug'ligiga (~0,6) tushirilgan.
 */
export const CELL_GROUPS: CellGroup[] = [
  { key: 'regolith', codes: [17], color: [72, 67, 59] },
  { key: 'chondrite', codes: [18], color: [72, 72, 44] },
  { key: 'breccia', codes: [19], color: [94, 80, 52] },
  { key: 'sinterCrust', codes: [20], color: [107, 73, 57], near: [137, 95, 75] }, // o'lchangan
  { key: 'sulfideRock', codes: [21], color: [99, 87, 51], near: [151, 132, 74] }, // o'lchangan
  { key: 'metallicRock', codes: [22], color: [80, 83, 81] }, // o'lchangan
  { key: 'phosphateRock', codes: [23], color: [60, 96, 118] },
  { key: 'denseOre', codes: [24], color: [75, 63, 52], near: [87, 78, 67] }, // o'lchangan
  { key: 'silicateRock', codes: [25], color: [107, 101, 87], near: [155, 150, 137] }, // o'lchangan
  { key: 'consolidatedRock', codes: [26], color: [118, 72, 22] },
  { key: 'waterIce', codes: [27], color: [108, 137, 150] }, // o'lchangan
  { key: 'carbonaceousRock', codes: [28], color: [42, 43, 46] },
  { key: 'cryoIce', codes: [29], color: [86, 52, 86] },
  { key: 'pressurizedIce', codes: [30], color: [54, 121, 116], near: [66, 148, 142] }, // o'lchangan
  { key: 'reactiveSulfide', codes: [31], color: [71, 71, 25] }, // o'lchangan
  { key: 'tectonicMass', codes: [15], color: [84, 78, 66] },
  { key: 'metallicCrust', codes: [16], color: [51, 51, 55] }, // o'lchangan
  { key: 'protofluid', codes: [45], color: [60, 200, 75] },
  { key: 'structure', codes: [32, 33, 34, 35, 36, 37, 38, 39, 40, 41], color: [160, 155, 150] },
]

/** Legendada yo'q, lekin hover'da nomi kerak bo'ladigan kodlar. */
const OTHER: CellGroup[] = [
  { key: 'road', codes: [13], color: [57, 57, 56] },
  { key: 'fedRoad', codes: [14], color: [57, 57, 56] },
  { key: 'space', codes: [7, 11, 12, 44], color: SPACE_COLOR },
  { key: 'hole', codes: [9, 10, 42, 43], color: [6, 6, 8] },
  { key: 'service', codes: [2, 3, 4, 5, 6, 8], color: [90, 90, 90] },
]

/** Bo'sh hujayra tubi: `terrain` kodi bo'yicha, o'yin skrinshotida o'lchangan. */
const FLOOR = new Map<number, Rgb>([
  [9, [6, 6, 8]], [10, [6, 6, 8]], [42, [6, 6, 8]], [43, [6, 6, 8]],
  [11, [54, 55, 54]], [12, [54, 55, 54]], [44, [54, 55, 54]],
  [13, [57, 57, 56]], [14, [57, 57, 56]],
  [16, [27, 26, 24]], [20, [38, 33, 28]], [21, [35, 33, 30]], [22, [24, 24, 23]], [24, [25, 22, 18]],
  [25, [35, 35, 35]], [27, [56, 57, 56]], [30, [48, 49, 50]], [31, [31, 30, 26]],
])
const FLOOR_DEFAULT: Rgb = [34, 33, 31]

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

/** O'lchanmagan jinslar uchun: yorug' qism o'rtachadan shuncha yorqin (o'lchanganlarining o'rtachasi). */
const NEAR_GAIN = 1.4
/** Shundan yorqin qilinmaydi — aks holda och ranglar oqarib, qirralar yo'qoladi. */
const NEAR_MAX = 200

/**
 * Yaqindan ko'rinishdagi rang. O'yinda yaqinlashgan sari tekstura ochiladi va ko'z uning o'rtacha
 * emas, yorug' rangini ko'radi; bir tekis hujayrada o'rtacha rang xira tuyuladi. Tusi o'sha.
 */
export function nearColor(g: CellGroup): Rgb {
  if (g.near) return g.near
  const k = Math.max(1, Math.min(NEAR_GAIN, NEAR_MAX / Math.max(...g.color)))
  return [Math.round(g.color[0] * k), Math.round(g.color[1] * k), Math.round(g.color[2] * k)]
}

/** Jins ranglari `near` darajasi bo'yicha (darajalar oz — `nearLevel`), har hujayrada hisoblanmasin. */
const nearPalettes = new Map<number, Map<number, Rgb>>()
function nearPalette(near: number): Map<number, Rgb> {
  let p = nearPalettes.get(near)
  if (!p) {
    p = new Map()
    for (const g of CELL_GROUPS) {
      const c = mix(g.color, nearColor(g), near)
      for (const code of g.codes) p.set(code, c)
    }
    nearPalettes.set(near, p)
  }
  return p
}

/** Bo'sh hujayra tubining rangi (`terrain` — orqa qatlamdagi jins). */
export function floorColor(terrain: number): Rgb {
  return FLOOR.get(terrain) ?? FLOOR_DEFAULT
}

/** `vividColor` da eng yorqin kanal qiymati. */
const VIVID = 225

/**
 * Hujayra rangi kanvasdagi belgi va ajratish uchun: o'sha tus, lekin yorqin — o'yin ranglari
 * qorong'i fonda ko'zga tashlanmaydi.
 */
export function vividColor(c: Rgb): Rgb {
  const k = VIVID / Math.max(c[0], c[1], c[2], 1)
  return [Math.round(c[0] * k), Math.round(c[1] * k), Math.round(c[2] * k)]
}

export function isSpace(code: number): boolean {
  return code === SPACE || code === DARKNESS || code === 12 || code === 44
}

/** Hujayrada hozir jins (yoki qurilma) turibdimi: bo'sh ham, qorong'i ham emas. */
export function isSolid(visible: number): boolean {
  return visible !== EMPTY && visible !== DARKNESS
}

/** O'yin qoidalaridagi `cellProps`: bot ustidan yura oladigan va qaziladigan hujayralar. */
const WALKABLE: ReadonlySet<number> = new Set([1, 4, 9, 10, 11, 12, 13, 14, 42, 43, 44, 45])
const DIGGABLE: ReadonlySet<number> = new Set([
  5, 6, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 33, 34, 35, 36, 37, 38, 39, 40, 41,
])

/** Old qatlam kodi bo'yicha «проходимое» / «копаемое»; `null` — joy hali ko'rilmagan. */
export function cellFlags(visible: number): { walkable: boolean; diggable: boolean } | null {
  if (visible === DARKNESS) return null
  return { walkable: WALKABLE.has(visible), diggable: DIGGABLE.has(visible) }
}

/** Old qatlam (`visible`) ma'lum bo'lsa — o'sha, bo'sh yoki qorong'i joyda — orqa qatlam (backend bilan bir xil). */
export function knownCell(terrain: number, visible: number): number {
  return isSolid(visible) ? visible : terrain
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

/** `explored` — faqat hali turgan jins (nomi eski havolalar `?mode=explored` uchun qolgan). */
export type MapMode = 'geology' | 'explored'

export interface PaintOptions {
  mode: MapMode
  /** Ajratib ko'rsatilgan kodlar; bo'sh bo'lsa — hammasi odatdagidek. */
  highlight: ReadonlySet<number>
  /**
   * Relyef o'yindagidek: hujayralarga yengil tekstura, tunnelga qaragan jins qirrasi yorug' (tunnel
   * tubiga uning soyasi tushadi), qorong'ilikka qaragani biroz to'q. Ranglar (legenda) o'sha.
   */
  relief?: boolean
  /** 0…1 — jinslar qanchalik yorqin (`nearLevel`): 0 — o'rtacha rang, 1 — yaqindan ko'rinish. */
  near?: number
}

/** Relyef uchun hujayra turi: jins, bo'sh joy (tunnel, teshik) yoki qorong'ilik. */
const SOLID = 0
const HOLLOW = 1
const DARK = 2
function reliefKind(visible: number): number {
  if (isSpace(visible)) return DARK
  return visible === EMPTY || cellKey(visible) === 'hole' ? HOLLOW : SOLID
}

/** Tunnelga yuqori/chap va pastki/o'ng qirrasi bilan qaragan jins (skrinshotda ×1,2…1,7). */
const RIM_TOP = 1.4
const RIM_BOTTOM = 1.28
/** Yorug' qirraning eng kuchli kanali shundan oshmaydi — muz kabi och jinslar oqarib, tusini yo'qotmasin. */
const RIM_MAX = 225
/** Qorong'ilikka qaragan jins. */
const RIM_DARK = 0.88
const CAST = 0.72
const GRAIN = 0.16
/** Yaqindan tekstura ham kuchliroq bilinadi. */
const GRAIN_NEAR = 0.26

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
 * Geologiya rejimida o'yindagidek: jins o'z rangida, bo'sh hujayra — tunnel tubi; "qolgan jins"
 * (`explored`) rejimida bo'sh hujayra — tuman. Ajratilgan jinslar yorqin, qolgani (qazib bo'linganlari ham) kulrang.
 */
export function paintColor(terrain: number, visible: number, opts: PaintOptions): Rgb | null {
  const code = knownCell(terrain, visible)
  if (opts.highlight.size) {
    if (isSpace(code)) return BACKGROUND
    const base = cellColor(code)
    if (!base) return null
    if (visible === EMPTY) return muted(floorColor(terrain))
    return opts.highlight.has(code) ? vividColor(base) : muted(base)
  }
  if (visible === EMPTY && cellColor(terrain)) {
    return opts.mode === 'explored' && !isSpace(terrain) ? FOG : floorColor(terrain)
  }
  if (isSpace(code)) return SPACE_COLOR
  return (opts.near ? nearPalette(opts.near).get(code) : null) ?? cellColor(code)
}

/**
 * Chunk'ni RGBA buferga chizadi: `(ox, oy)` — chunk'ning chap-yuqori pikseli, `stride` — qator kengligi
 * (piksel). Chizilmaydigan hujayralar shaffof qoladi.
 */
export function paintChunk(
  out: Uint8ClampedArray, stride: number, ox: number, oy: number,
  terrain: Uint8Array, visible: Uint8Array, opts: PaintOptions,
): void {
  let kind: Uint8Array | null = null
  const texture = opts.near && !opts.highlight.size ? GRAIN + (GRAIN_NEAR - GRAIN) * opts.near : GRAIN
  if (opts.relief) {
    kind = new Uint8Array(CELLS)
    for (let i = 0; i < CELLS; i++) kind[i] = reliefKind(visible[i])
  }
  for (let i = 0; i < CELLS; i++) {
    const c = paintColor(terrain[i], visible[i], opts)
    if (!c) continue
    const cx = i & 31
    const cy = i >> 5
    let k = 1
    if (kind) {
      k = 1 - texture / 2 + grain(ox + cx, oy + cy) * texture
      // chunk chetidagi qo'shnisi noma'lum — u tomonda qirra chizilmaydi
      const up = cy > 0 ? kind[i - CHUNK] : kind[i]
      const left = cx > 0 ? kind[i - 1] : kind[i]
      const down = cy < CHUNK - 1 ? kind[i + CHUNK] : kind[i]
      const right = cx < CHUNK - 1 ? kind[i + 1] : kind[i]
      if (kind[i] === SOLID) {
        const rim = up === HOLLOW || left === HOLLOW ? RIM_TOP : down === HOLLOW || right === HOLLOW ? RIM_BOTTOM : 0
        if (rim) k = Math.min(k * rim, RIM_MAX / Math.max(c[0], c[1], c[2], 1))
        else if (up === DARK || left === DARK || down === DARK || right === DARK) k *= RIM_DARK
      } else if (up === SOLID || left === SOLID) {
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

/**
 * Uzoqdan ko'rinishda bitta chunk rangi: asosiy jins, `hollow` (bo'sh hujayralar ulushi, %) va
 * ajratish hisobga olinadi. Bo'shagan qismi tunnel tubi rangida — yaqindagi o'rtacha rang bilan bir xil.
 */
export function overviewColor(
  dominant: number, hollow: number, rocks: number, opts: PaintOptions, highlightMask: number,
): Rgb {
  if (highlightMask) {
    const hit = rocks & highlightMask
    if (!hit) return isSpace(dominant) ? BACKGROUND : muted(cellColor(dominant) ?? FOG)
    // chunk'da ajratilgan jins bor — eng birinchisining rangida
    const code = MASK_FIRST + Math.log2(hit & -hit)
    return vividColor(cellColor(code) ?? FOG)
  }
  if (isSpace(dominant)) return SPACE_COLOR
  const base = cellColor(dominant) ?? FOG
  return mix(base, opts.mode === 'explored' ? FOG : floorColor(dominant), Math.min(100, hollow) / 100)
}

export function rgbCss(c: Rgb): string {
  return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
}

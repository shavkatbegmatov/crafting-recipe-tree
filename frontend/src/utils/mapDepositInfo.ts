import { CHUNK, knownCell } from './mapCells'

export type FormationShape = '2x1' | '2x2' | '3x2' | '4x3'

export interface DepositFormation {
  shape: FormationShape
  kindKey: string
  oreCode: string
}

export interface RockDepositInfo {
  key: string
  mainOre: string
  formations: readonly DepositFormation[]
}

const ROCK_LIST: readonly (RockDepositInfo & { codes: readonly number[] })[] = [
  {
    key: 'silicateRock',
    codes: [24],
    mainOre: 'Alumite',
    formations: [
      { shape: '2x1', kindKey: 'alumiteVein', oreCode: 'Alumite' },
      { shape: '2x2', kindKey: 'alumiteBlock', oreCode: 'Quartz' },
      { shape: '3x2', kindKey: 'alumiteMonolith', oreCode: 'Beryl' },
      { shape: '4x3', kindKey: 'alumiteBed', oreCode: 'Zircon' },
    ],
  },
  {
    key: 'denseOre',
    codes: [23],
    mainOre: 'MagneticMass',
    formations: [
      { shape: '2x1', kindKey: 'denseOreVein', oreCode: 'MagneticMass' },
      { shape: '2x2', kindKey: 'denseOreBlock', oreCode: 'Coltan' },
      { shape: '3x2', kindKey: 'denseOreMonolith', oreCode: 'Wolframite' },
      { shape: '4x3', kindKey: 'denseOreCore', oreCode: 'Uraninite' },
    ],
  },
  {
    key: 'metallicRock',
    codes: [21],
    mainOre: 'MeteoricIron',
    formations: [
      { shape: '2x1', kindKey: 'metallicVein', oreCode: 'MeteoricIron' },
      { shape: '2x2', kindKey: 'metallicBlock', oreCode: 'Platinum' },
      { shape: '3x2', kindKey: 'metallicMonolith', oreCode: 'Iridium' },
      { shape: '4x3', kindKey: 'metallicMassif', oreCode: 'Rhodium' },
    ],
  },
  {
    key: 'sulfideRock',
    codes: [20],
    mainOre: 'Chalcopyrite',
    formations: [
      { shape: '2x1', kindKey: 'sulfideVein', oreCode: 'Chalcopyrite' },
      { shape: '2x2', kindKey: 'sulfideLens', oreCode: 'Cobaltite' },
      { shape: '3x2', kindKey: 'sulfideMonolith', oreCode: 'Molybdenite' },
      { shape: '4x3', kindKey: 'sulfidePocket', oreCode: 'Bismuth' },
    ],
  },
  {
    key: 'reactiveSulfide',
    codes: [30],
    mainOre: 'Chalcopyrite',
    formations: [
      { shape: '2x2', kindKey: 'sulfideLens', oreCode: 'Cobaltite' },
      { shape: '4x3', kindKey: 'sulfidePocket', oreCode: 'Bismuth' },
    ],
  },
  {
    key: 'phosphateRock',
    codes: [22],
    mainOre: 'Apatite',
    formations: [
      { shape: '2x1', kindKey: 'phosphateVein', oreCode: 'Apatite' },
      { shape: '2x2', kindKey: 'phosphateLens', oreCode: 'Xenotime' },
      { shape: '3x2', kindKey: 'phosphateMonolith', oreCode: 'Triphylite' },
      { shape: '4x3', kindKey: 'phosphateBed', oreCode: 'Monazite' },
    ],
  },
  {
    key: 'carbonaceousRock',
    codes: [27],
    mainOre: 'CarbonMass',
    formations: [
      { shape: '3x2', kindKey: 'carbonBed', oreCode: 'Graphite' },
      { shape: '4x3', kindKey: 'carbonMassif', oreCode: 'Diamond' },
    ],
  },
  {
    key: 'waterIce',
    codes: [26],
    mainOre: 'Water',
    formations: [
      { shape: '2x2', kindKey: 'iceLens', oreCode: 'Salt' },
      { shape: '4x3', kindKey: 'iceMassif', oreCode: 'Borate' },
    ],
  },
  {
    key: 'cryoIce',
    codes: [28],
    mainOre: 'CarbonDioxide',
    formations: [
      { shape: '2x1', kindKey: 'cryoIceVein', oreCode: 'CarbonDioxide' },
      { shape: '2x2', kindKey: 'cryoIceBlock', oreCode: 'Ammonia' },
      { shape: '3x2', kindKey: 'cryoIceLens', oreCode: 'Methane' },
      { shape: '4x3', kindKey: 'cryoIceVault', oreCode: 'NobleGases' },
    ],
  },
  {
    key: 'pressurizedIce',
    codes: [29],
    mainOre: 'Water',
    formations: [
      { shape: '2x2', kindKey: 'iceLens', oreCode: 'Salt' },
      { shape: '3x2', kindKey: 'cryoIceLens', oreCode: 'Methane' },
    ],
  },
  { key: 'regolith', codes: [16], mainOre: 'WasteRock', formations: [] },
  { key: 'chondrite', codes: [17], mainOre: 'MeteoricIron', formations: [] },
  { key: 'breccia', codes: [18], mainOre: 'WasteRock', formations: [] },
  { key: 'sinterCrust', codes: [19], mainOre: 'Chalcopyrite', formations: [] },
  { key: 'consolidatedRock', codes: [25], mainOre: 'WasteRock', formations: [] },
  { key: 'tectonicMass', codes: [14], mainOre: 'WasteRock', formations: [] },
  { key: 'metallicCrust', codes: [15], mainOre: 'MeteoricIron', formations: [] },
  { key: 'protofluid', codes: [44], mainOre: 'NobleGases', formations: [] },
]

const BY_CODE = new Map<number, RockDepositInfo>()
const BY_KEY = new Map<string, RockDepositInfo>()
for (const r of ROCK_LIST) {
  const info: RockDepositInfo = { key: r.key, mainOre: r.mainOre, formations: r.formations }
  BY_KEY.set(r.key, info)
  for (const c of r.codes) BY_CODE.set(c, info)
}

/** Hujayra kodi bo'yicha ruda va jila/kon turlari ma'lumoti. */
export function rockDepositInfo(code: number): RockDepositInfo | null {
  return BY_CODE.get(code) ?? null
}

/** Jins kaliti (`map.cell.<key>`) bo'yicha ruda va jila/kon turlari ma'lumoti. */
export function rockDepositInfoByKey(key: string): RockDepositInfo | null {
  return BY_KEY.get(key) ?? null
}

const SHAPE_DIMS: readonly { shape: FormationShape; dims: readonly [number, number][] }[] = [
  { shape: '4x3', dims: [[4, 3], [3, 4]] },
  { shape: '3x2', dims: [[3, 2], [2, 3]] },
  { shape: '2x2', dims: [[2, 2]] },
  { shape: '2x1', dims: [[2, 1], [1, 2]] },
]

function hasSolidRect(
  terrain: Uint8Array,
  visible: Uint8Array,
  lx: number,
  ly: number,
  code: number,
  w: number,
  h: number,
): boolean {
  const xStart = Math.max(0, lx - w + 1)
  const xEnd = Math.min(CHUNK - w, lx)
  const yStart = Math.max(0, ly - h + 1)
  const yEnd = Math.min(CHUNK - h, ly)
  for (let y0 = yStart; y0 <= yEnd; y0++) {
    for (let x0 = xStart; x0 <= xEnd; x0++) {
      let ok = true
      for (let dy = 0; dy < h && ok; dy++) {
        const row = (y0 + dy) * CHUNK
        for (let dx = 0; dx < w; dx++) {
          if (knownCell(terrain[row + x0 + dx], visible[row + x0 + dx]) !== code) {
            ok = false
            break
          }
        }
      }
      if (ok) return true
    }
  }
  return false
}

/**
 * Chunk ichidagi `(lx, ly)` hujayra qanday tutash kon to'rtburchagiga kirishini aniqlaydi
 * (`4x3`, `3x2`, `2x2`, `2x1`). Mos jila turi bo'lmasa null.
 */
export function detectPatchFormation(
  terrain: Uint8Array,
  visible: Uint8Array,
  lx: number,
  ly: number,
): DepositFormation | null {
  if (lx < 0 || ly < 0 || lx >= CHUNK || ly >= CHUNK) return null
  const idx = ly * CHUNK + lx
  if (idx >= terrain.length || idx >= visible.length) return null
  const code = knownCell(terrain[idx], visible[idx])
  const info = rockDepositInfo(code)
  if (!info || info.formations.length === 0) return null

  const byShape = new Map(info.formations.map((f) => [f.shape, f]))
  for (const { shape, dims } of SHAPE_DIMS) {
    const f = byShape.get(shape)
    if (!f) continue
    if (dims.some(([w, h]) => hasSolidRect(terrain, visible, lx, ly, code, w, h))) {
      return f
    }
  }
  return null
}

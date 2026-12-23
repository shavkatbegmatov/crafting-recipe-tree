import { resolveTile, type CellAt, type RockTile, type TileShape } from './mapTiling'

/** Jinsning bitta blok turi. Nomi — i18n `map.formation.<kindKey>`. */
export interface DepositFormation {
  shape: TileShape
  kindKey: string
  /** Shu blokdan asosiy rudaga qo'shimcha chiqadigan ruda; asosiysining o'zi — qo'shimchasi yo'q. */
  oreCode: string
}

export interface RockDepositInfo {
  key: string
  mainOre: string
  /** Yakka hujayra nomi; `null` — jins bloklarga bo'linmaydi. */
  singleKey: string | null
  /** Bir hujayradan katta bloklar, kichigidan. */
  formations: readonly DepositFormation[]
}

/** Jins va uning hujayra kodi. */
export type RockRow = RockDepositInfo & { code: number }

function ores(key: string, code: number, mainOre: string, singleKey: string,
  formations: [TileShape, string, string][]): RockRow {
  return {
    key, code, mainOre, singleKey,
    formations: formations.map(([shape, kindKey, oreCode]) => ({ shape, kindKey, oreCode })),
  }
}

function waste(key: string, code: number): RockRow {
  return { key, code, mainOre: 'WasteRock', singleKey: null, formations: [] }
}

/**
 * O'yinning o'z ma'lumoti: ruda — qoidalardagi `lootByShape` (o'yinga kirish freymi), blok nomlari —
 * `cells` jadvali. Bu yerda yo'q jinslardan (15, 16, 30, 31, 45) o'yin qoidalarida hech narsa chiqmaydi.
 */
const ROCK_LIST: readonly RockRow[] = [
  ores('silicateRock', 25, 'Alumite', 'alumiteBlock', [
    ['2x1', 'alumiteVein', 'Alumite'],
    ['2x2', 'quartzMass', 'Quartz'],
    ['3x2', 'berylCluster', 'Beryl'],
    ['4x3', 'zirconBed', 'Zircon'],
  ]),
  ores('denseOre', 24, 'MagneticMass', 'denseOreNodule', [
    ['2x1', 'denseOreVein', 'MagneticMass'],
    ['2x2', 'coltanMass', 'Coltan'],
    ['3x2', 'wolframiteSlab', 'Wolframite'],
    ['4x3', 'uraninitePitchblende', 'Uraninite'],
  ]),
  ores('metallicRock', 22, 'MeteoricIron', 'metallicNodule', [
    ['2x1', 'metallicVein', 'MeteoricIron'],
    ['2x2', 'platinumMass', 'Platinum'],
    ['3x2', 'iridiumSlab', 'Iridium'],
    ['4x3', 'rhodiumCore', 'Rhodium'],
  ]),
  ores('sulfideRock', 21, 'Chalcopyrite', 'sulfideNodule', [
    ['2x1', 'sulfideVein', 'Chalcopyrite'],
    ['2x2', 'molybdeniteMass', 'Molybdenite'],
    ['3x2', 'cobaltiteLens', 'Cobaltite'],
    ['4x3', 'bismuthPocket', 'Bismuth'],
  ]),
  ores('phosphateRock', 23, 'Apatite', 'phosphateNodule', [
    ['2x1', 'phosphateVein', 'Apatite'],
    ['2x2', 'triphyliteMass', 'Triphylite'],
    ['3x2', 'xenotimeLens', 'Xenotime'],
    ['4x3', 'monaziteBed', 'Monazite'],
  ]),
  ores('cryoIce', 29, 'CarbonDioxide', 'cryoIceLump', [
    ['2x1', 'cryoIceVein', 'CarbonDioxide'],
    ['2x2', 'ammoniaPocket', 'Ammonia'],
    ['3x2', 'methaneLens', 'Methane'],
    ['4x3', 'cryogasReservoir', 'NobleGases'],
  ]),
  ores('carbonaceousRock', 28, 'CarbonMass', 'carbonaceousBlock', [
    ['3x2', 'graphiteBed', 'Graphite'],
    ['4x3', 'diamondKimberlite', 'Diamond'],
  ]),
  ores('waterIce', 27, 'Water', 'iceBlock', [
    ['3x2', 'brineLens', 'Salt'],
    ['4x3', 'borateBrine', 'Borate'],
  ]),
  waste('regolith', 17),
  waste('chondrite', 18),
  waste('breccia', 19),
  waste('sinterCrust', 20),
  waste('consolidatedRock', 26),
]

/** Barcha jinslar: ruda va bloklari bilan. */
export const ROCK_DEPOSITS = ROCK_LIST

const BY_CODE = new Map(ROCK_LIST.map((r) => [r.code, r]))
const BY_KEY = new Map(ROCK_LIST.map((r) => [r.key, r]))
const SHAPES = new Map(ROCK_LIST.map((r) => [r.code, new Set(r.formations.map((f) => f.shape))]))

/** Hujayra kodi bo'yicha ruda va blok turlari; `null` — bu jinsdan ruda chiqmaydi. */
export function rockDepositInfo(code: number): RockDepositInfo | null {
  return BY_CODE.get(code) ?? null
}

/** Jins kaliti (`map.cell.<key>`) bo'yicha ruda va blok turlari. */
export function rockDepositInfoByKey(key: string): RockDepositInfo | null {
  return BY_KEY.get(key) ?? null
}

/** Blokdan bir urinishda chiqadigan ruda: miqdori (kg) va ehtimoli (%). */
export interface BlockDrop {
  code: string
  kg: number
  pct: number
}

/**
 * O'yindagi «базовый дроп» — qoidalardagi `lootByShape` ning o'zi (o'yinga kirish freymidan olingan):
 * jins kodi → blok shakli → [ruda, kg, ehtimol %]. Bot modullari (отбойник, грануляция, …) hisobsiz.
 */
const LOOT: Readonly<Record<number, Partial<Record<TileShape, readonly (readonly [string, number, number])[]>>>> = {
  17: {
    '1x1': [['WasteRock', 0.1, 100]],
  },
  18: {
    '1x1': [['WasteRock', 0.08, 100]],
  },
  19: {
    '1x1': [['WasteRock', 0.06, 50]],
  },
  20: {
    '1x1': [['WasteRock', 0.02, 10]],
  },
  21: {
    '1x1': [['Chalcopyrite', 0.04, 20]],
    '2x1': [['Chalcopyrite', 0.04, 15]],
    '2x2': [['Chalcopyrite', 0.04, 10], ['Molybdenite', 0.02, 60]],
    '3x2': [['Chalcopyrite', 0.04, 10], ['Cobaltite', 0.01, 3.9]],
    '4x3': [['Chalcopyrite', 0.04, 15], ['Bismuth', 0.01, 7]],
  },
  22: {
    '1x1': [['MeteoricIron', 0.01, 20]],
    '2x1': [['MeteoricIron', 0.01, 18]],
    '2x2': [['MeteoricIron', 0.02, 15], ['Platinum', 0.02, 40]],
    '3x2': [['MeteoricIron', 0.02, 12], ['Iridium', 0.05, 6.2]],
    '4x3': [['MeteoricIron', 0.01, 10], ['Rhodium', 0.01, 100]],
  },
  23: {
    '1x1': [['Apatite', 0.02, 40]],
    '2x1': [['Apatite', 0.02, 35]],
    '2x2': [['Apatite', 0.03, 30], ['Triphylite', 0.04, 25]],
    '3x2': [['Apatite', 0.02, 25], ['Xenotime', 0.01, 50]],
    '4x3': [['Apatite', 0.03, 20], ['Monazite', 0.02, 10]],
  },
  24: {
    '1x1': [['MagneticMass', 0.01, 5]],
    '2x1': [['MagneticMass', 0.01, 10]],
    '2x2': [['MagneticMass', 0.03, 5], ['Coltan', 0.1, 2]],
    '3x2': [['MagneticMass', 0.04, 4], ['Wolframite', 0.05, 1]],
    '4x3': [['MagneticMass', 0.04, 3], ['Uraninite', 0.01, 10]],
  },
  25: {
    '1x1': [['Alumite', 0.04, 25]],
    '2x1': [['Alumite', 0.04, 22]],
    '2x2': [['Alumite', 0.05, 20], ['Quartz', 0.08, 25]],
    '3x2': [['Alumite', 0.06, 18], ['Beryl', 0.02, 25]],
    '4x3': [['Alumite', 0.07, 15], ['Zircon', 0.04, 20]],
  },
  26: {
    '1x1': [['WasteRock', 0.04, 20]],
  },
  27: {
    '1x1': [['Water', 0.02, 100]],
    '3x2': [['Water', 0.04, 100], ['Salt', 0.03, 20]],
    '4x3': [['Water', 0.04, 100], ['Borate', 0.07, 10]],
  },
  28: {
    '1x1': [['CarbonMass', 0.02, 100]],
    '3x2': [['CarbonMass', 0.02, 100], ['Graphite', 0.02, 50]],
    '4x3': [['CarbonMass', 0.02, 100], ['Diamond', 0.09, 20]],
  },
  29: {
    '1x1': [['CarbonDioxide', 0.01, 100]],
    '2x1': [['CarbonDioxide', 0.01, 70]],
    '2x2': [['CarbonDioxide', 0.01, 50], ['Ammonia', 0.02, 100]],
    '3x2': [['CarbonDioxide', 0.01, 20], ['Methane', 0.1, 4.6]],
    '4x3': [['CarbonDioxide', 0.01, 10], ['NobleGases', 0.01, 100]],
  },
}

/** Jinslardan chiqadigan barcha rudalar (o'yin kodlari). */
export const ALL_ORES: readonly string[] = [...new Set(
  Object.values(LOOT).flatMap((shapes) => Object.values(shapes).flatMap((drops) => drops.map(([ore]) => ore))),
)]

/** Shu jins va shakldagi blokning bazaviy dropi; o'yin qoidalarida yozuvi bo'lmasa — bo'sh. */
export function blockDrops(code: number, shape: TileShape): BlockDrop[] {
  return (LOOT[code]?.[shape] ?? []).map(([ore, kg, pct]) => ({ code: ore, kg, pct }))
}

/** Xaritadagi aniq blok: joyi, nomi va undan chiqadigan rudalar. */
export interface RockBlock extends RockTile {
  kindKey: string
  /** Asosiy ruda, keyin (bo'lsa) shu blokning qo'shimcha rudasi. */
  ores: string[]
}

/** `(x, y)` da turgan blok; `null` — jins bloklarga bo'linmaydi (yoki hujayra noma'lum). */
export function rockBlockAt(cellAt: CellAt, x: number, y: number): RockBlock | null {
  const code = cellAt(x, y)
  const info = code == null ? null : BY_CODE.get(code)
  if (!info?.singleKey) return null
  const tile = resolveTile(cellAt, x, y, SHAPES.get(info.code)!)
  const f = info.formations.find((e) => e.shape === tile.shape)
  return {
    ...tile,
    kindKey: f?.kindKey ?? info.singleKey,
    ores: f && f.oreCode !== info.mainOre ? [info.mainOre, f.oreCode] : [info.mainOre],
  }
}

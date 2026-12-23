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

type RockRow = RockDepositInfo & { code: number }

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

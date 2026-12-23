import type { MiningBot, MiningProfile } from '../api/map'
import { blockDrops, type BlockDrop } from './mapDepositInfo'
import { BLOCK_ORES, type BlockOre } from './oreBlocks'

/**
 * O'yindagi hujayra oynasidagi to'liq hisob: «базовый дроп» → ekstraktorlar → bur (faqat ehtimolga) →
 * korpus → sputnik bonusi → ko'nikmalar → «ИТОГО». Tartibi va qoidalari o'yinnikidek; ko'paytmalar
 * recorder o'yindan o'qigan {@link MiningProfile} dan.
 */
export interface DropStage {
  kind: 'extractors' | 'drill' | 'body' | 'region' | 'skill'
  /** Modul yoki ko'nikma kodi (nomi uchun); sputnik va ekstraktorlarda `null`. */
  code: string | null
  mult: number
}

export interface DropBreakdown {
  stages: DropStage[]
  kg: number
  /** Jami ehtimol, % — 100 dan oshmaydi. */
  pct: number
}

/** Minerallar sinfi → shu sinf ko'nikmasi (o'yindagi `Ability.targetClass`). */
const CLASS_ITEMS: Readonly<Record<string, readonly string[]>> = {
  Filtration: ['Water', 'Salt', 'Borate'],
  Carbosorption: ['CarbonMass', 'Graphite', 'Diamond'],
  Granulation: ['Alumite', 'Quartz', 'Beryl', 'Zircon'],
  Extraction: ['MeteoricIron', 'Platinum', 'Iridium', 'Rhodium'],
  Washing: ['Chalcopyrite', 'Molybdenite', 'Cobaltite', 'Bismuth'],
  Trapping: ['CarbonDioxide', 'Ammonia', 'Methane', 'NobleGases'],
  Leaching: ['Apatite', 'Triphylite', 'Xenotime', 'Monazite'],
  Demagnetization: ['MagneticMass', 'Coltan', 'Wolframite', 'Uraninite'],
  Selectivity: ['WasteRock'],
}
const CLASS_SKILL = new Map(Object.entries(CLASS_ITEMS).flatMap(([skill, items]) => items.map((i) => [i, skill])))
/** Bir necha sinfga umumiy ko'nikma — sinf ko'nikmasidan oldin turadi. */
const GROUP_SKILL: Readonly<Record<string, string>> = {
  Demagnetization: 'Crushing', Extraction: 'Crushing', Washing: 'Crushing',
  Trapping: 'Excavation', Filtration: 'Excavation', Carbosorption: 'Excavation',
}

/** Shu mineralga ta'sir qiladigan ko'nikmalar, o'yindagi tartibda. */
export function skillChain(code: string): string[] {
  const own = CLASS_SKILL.get(code)
  return ['Mining', own && GROUP_SKILL[own], own].filter((s): s is string => !!s)
}

const isOne = (m: number) => m >= 0.9999 && m <= 1.0001

/** `bot` — `null` bo'lsa modullarsiz; `region` — sputnikdagi qazish koeffitsienti. */
export function dropBreakdown(
  drop: BlockDrop, skills: MiningProfile['skills'], bot: MiningBot | null, region: number,
): DropBreakdown {
  const all: DropStage[] = [
    { kind: 'extractors', code: null, mult: bot?.items.find((i) => i.code === drop.code)?.mult ?? 1 },
    { kind: 'drill', code: bot?.drillCode ?? null, mult: bot?.drill ?? 1 },
    { kind: 'body', code: bot?.bodyCode ?? null, mult: bot?.body ?? 1 },
    { kind: 'region', code: null, mult: region },
    ...skillChain(drop.code).map((code): DropStage => (
      { kind: 'skill', code, mult: skills.find((s) => s.code === code)?.mult ?? 1 }
    )),
  ]
  const stages = all.filter((s) => !isOne(s.mult))
  let { kg, pct } = drop
  for (const s of stages) {
    if (s.kind === 'drill') pct *= s.mult
    else kg *= s.mult
  }
  return { stages, kg, pct: Math.min(100, pct) }
}

/** Blokdan bir marta qazishda o'rtacha tushum, ₣: Σ kg × ehtimol × narx. Hech birining narxi bo'lmasa — `null`. */
export function dropsValue(
  drops: readonly BlockDrop[], priceOf: (code: string) => number | null | undefined,
  mining: { skills: MiningProfile['skills']; bot: MiningBot | null; region: number } | null,
): number | null {
  let sum = 0
  let known = false
  for (const d of drops) {
    const price = priceOf(d.code)
    if (price == null || !(price > 0)) continue
    const total = mining ? dropBreakdown(d, mining.skills, mining.bot, mining.region) : d
    sum += total.kg * (total.pct / 100) * price
    known = true
  }
  return known ? sum : null
}

/** Ruda bloklari bir marta qazishdagi tushumi bo'yicha, qimmatidan (narxi yo'qlari tushib qoladi). */
export function rankedBlocks(
  priceOf: (code: string) => number | null | undefined,
  mining: { skills: MiningProfile['skills']; bot: MiningBot | null; region: number } | null,
): { ore: BlockOre; value: number }[] {
  return BLOCK_ORES
    .flatMap((ore) => {
      const value = dropsValue(blockDrops(ore.rockCode, ore.shape), priceOf, mining)
      return value != null && priceOf(ore.oreCode) ? [{ ore, value }] : []
    })
    .sort((a, b) => b.value - a.value)
}

/**
 * Hisobga olinadigan bot: tanlangani, bo'lmasa kuzatilayotgani, bo'lmasa hujayraga eng yaqini.
 * (O'yinda — boshqarilayotgan bot, sayt uni bilmaydi.)
 */
export function miningBotFor(
  bots: readonly { id: string; pos: [number, number] | null }[], cell: [number, number],
  picked: string | null, follow: string | null,
): string | null {
  for (const id of [picked, follow]) {
    if (id && bots.some((b) => b.id === id)) return id
  }
  const dist = (p: [number, number] | null) => (p ? Math.hypot(p[0] - cell[0], p[1] - cell[1]) : Infinity)
  return bots.reduce<{ id: string; d: number } | null>((best, b) => {
    const d = dist(b.pos)
    return best && best.d <= d ? best : { id: b.id, d }
  }, null)?.id ?? null
}

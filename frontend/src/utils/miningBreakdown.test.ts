import { describe, expect, it } from 'vitest'
import type { MiningBot } from '../api/map'
import { ALL_ORES, blockDrops } from './mapDepositInfo'
import { dropBreakdown, dropsValue, miningBotFor, rankedBlocks, skillChain } from './miningBreakdown'
import { TRIP_KG } from './miningValue'

const SKILLS = [
  { code: 'Mining', level: 135, mult: 2.0484 },
  { code: 'Crushing', level: 65, mult: 1.3973 },
  { code: 'Selectivity', level: 54, mult: 0.6038 },
  { code: 'Granulation', level: 46, mult: 3.0881 },
]
const BOT: MiningBot = {
  id: 'a', drill: 4, body: 1.1, drillCode: 'Impactor', bodyCode: 'BodyCargo', items: [{ code: 'Quartz', mult: 1.5 }],
}
const kinds = (b: ReturnType<typeof dropBreakdown>) => b.stages.map((s) => s.code ?? s.kind)

describe('miningBreakdown', () => {
  it("o'yin skrinshotidagi son: Кварцевый массив, отбойник ×4, корпус ×1.1", () => {
    const bot = { ...BOT, items: [] }
    const alumite = dropBreakdown({ code: 'Alumite', kg: 0.05, pct: 20 }, SKILLS, bot, 1)
    expect(alumite.kg.toFixed(2)).toBe('0.35')
    expect(alumite.pct).toBe(80)
    const quartz = dropBreakdown({ code: 'Quartz', kg: 0.08, pct: 25 }, SKILLS, bot, 1)
    expect(quartz.kg.toFixed(2)).toBe('0.56')
    expect(quartz.pct).toBe(100)
    expect(kinds(quartz)).toEqual(['Impactor', 'BodyCargo', 'Mining', 'Granulation'])
  })

  it("qatorlar o'yindagi tartibda, ta'siri yo'g'i ko'rinmaydi, ehtimol 100% dan oshmaydi", () => {
    const quartz = dropBreakdown({ code: 'Quartz', kg: 1, pct: 60 }, SKILLS, BOT, 2)
    expect(kinds(quartz)).toEqual(['extractors', 'Impactor', 'BodyCargo', 'region', 'Mining', 'Granulation'])
    expect(quartz.kg).toBeCloseTo(1.5 * 1.1 * 2 * 2.0484 * 3.0881)
    expect(quartz.pct).toBe(100)
    expect(dropBreakdown({ code: 'Water', kg: 0.02, pct: 100 }, [], null, 1)).toEqual({ stages: [], kg: 0.02, pct: 100 })
    const waste = dropBreakdown({ code: 'WasteRock', kg: 0.1, pct: 100 }, SKILLS, null, 1)
    expect(kinds(waste)).toEqual(['Mining', 'Selectivity'])
    expect(waste.kg).toBeLessThan(0.1 * 2.0484)
  })

  it("har rudaning sinf ko'nikmasi bor", () => {
    expect(skillChain('Uraninite')).toEqual(['Mining', 'Crushing', 'Demagnetization'])
    expect(skillChain('Salt')).toEqual(['Mining', 'Excavation', 'Filtration'])
    expect(skillChain('Xenotime')).toEqual(['Mining', 'Leaching'])
    for (const ore of ALL_ORES) expect(skillChain(ore).length, ore).toBeGreaterThan(1)
  })

  it("blokning puldagi qiymati: kg × ehtimol × narx, narxi yo'q ruda hisobga olinmaydi", () => {
    const quartz = blockDrops(25, '2x2')
    const prices: Record<string, number> = { Alumite: 10, Quartz: 100 }
    const sale = (c: string, kg: number) => (prices[c] ? prices[c] * kg : null)
    // bazaviy: 0,05 кг · 20% · 10 ₣ + 0,08 кг · 25% · 100 ₣
    expect(dropsValue(quartz, sale, null)).toBeCloseTo(0.1 + 2)
    const bot = { ...BOT, items: [] }
    const k = 1.1 * 2.0484 * 3.0881
    expect(dropsValue(quartz, sale, { skills: SKILLS, bot, region: 2 })).toBeCloseTo(2 * k * (0.05 * 0.8 * 10 + 0.08 * 100))
    expect(dropsValue(quartz, (c, kg) => (c === 'Alumite' ? 10 * kg : null), null)).toBeCloseTo(0.1)
    expect(dropsValue(quartz, () => null, null)).toBeNull()
    expect(dropsValue([], sale, null)).toBeNull()
  })

  it("eng qimmat xaridor ozgina olsa, qiymat uning narxida emas — reysdagi yukni sotish bo'yicha", () => {
    // suv 1 kg har safar, borat 0,1 kg: 1 000 kg yukda ~909 kg suv va ~91 kg borat
    const drops = [{ code: 'Water', kg: 1, pct: 100 }, { code: 'Borate', kg: 1, pct: 10 }]
    // boratning 2 000 ₣ lik xaridori atigi 0,5 kg oladi, qolganini — 20 ₣ dan
    const sale = (c: string, kg: number) =>
      (c === 'Water' ? kg : Math.min(kg, 0.5) * 2000 + Math.max(0, kg - 0.5) * 20)
    const digs = TRIP_KG / 1.1
    expect(dropsValue(drops, sale, null)).toBeCloseTo(1 + (1000 + (0.1 * digs - 0.5) * 20) / digs)
    expect(dropsValue(drops, sale, null)).toBeLessThan(5) // eng yuqori narxda 201 bo'lardi
  })

  it("bloklar qimmatidan; o'z rudasining narxi yo'q blok ro'yxatga kirmaydi", () => {
    const prices: Record<string, number> = { Alumite: 10, Quartz: 100, Zircon: 2000, MeteoricIron: 5, Rhodium: 50 }
    const top = rankedBlocks((c, kg) => (prices[c] ? prices[c] * kg : null), null)
    expect(top.map((b) => b.ore.oreCode)).toEqual(['Zircon', 'Quartz', 'Rhodium'])
    expect(top[0].value).toBeCloseTo(0.07 * 0.15 * 10 + 0.04 * 0.2 * 2000)
    expect(rankedBlocks(() => null, null)).toEqual([])
  })

  it("bot: tanlangani, keyin kuzatilayotgani, keyin eng yaqini", () => {
    const bots: { id: string; pos: [number, number] | null }[] = [
      { id: 'n', pos: null }, { id: 'far', pos: [100, 100] }, { id: 'near', pos: [11, 10] },
    ]
    expect(miningBotFor(bots, [10, 10], null, null)).toBe('near')
    expect(miningBotFor(bots, [10, 10], null, 'far')).toBe('far')
    expect(miningBotFor(bots, [10, 10], 'n', 'far')).toBe('n')
    expect(miningBotFor(bots, [10, 10], 'yashirilgan', null)).toBe('near')
    expect(miningBotFor([bots[0]], [10, 10], null, null)).toBe('n')
    expect(miningBotFor([], [10, 10], null, null)).toBeNull()
  })
})

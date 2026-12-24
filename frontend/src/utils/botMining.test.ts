import { describe, expect, it } from 'vitest'
import type { BotTelemetry } from '../api/map'
import {
  MINING_STALE_MS, botMining, cargoPartial, formatMiningDuration, formatMiningRate, miningElapsed, miningValuePerHour,
} from './botMining'

const AT = 1_800_000_000_000

const tel = (over: Partial<BotTelemetry> = {}): BotTelemetry => ({
  status: 'mining',
  extraction: {
    startedAt: AT - 378_000,
    at: AT,
    items: [
      { code: 'WasteRock', amount: 2.04, rate: 47.5 },
      { code: 'Chalcopyrite', amount: 55.38, rate: 411.6 },
      { code: 'Bismuth', amount: 3.15, rate: 0 },
      { code: 'Alumite', amount: 7.41, rate: 93.5 },
      { code: 'Molybdenite', amount: 6.65, rate: 0 },
      { code: 'Beryl', amount: 0, rate: 0, missed: 0.4 },
    ],
  },
  ...over,
})

describe('botMining', () => {
  it('hozir qazilayotganlar tezlik bo\'yicha, bo\'sh jins oxirida; avvalgilar miqdor bo\'yicha', () => {
    const m = botMining(tel(), AT + 2000)!
    expect(m.active.map((i) => i.code)).toEqual(['Chalcopyrite', 'Alumite', 'WasteRock'])
    expect(m.earlier.map((i) => i.code)).toEqual(['Molybdenite', 'Bismuth'])
    expect(m.missed.map((i) => i.code)).toEqual(['Beryl'])
  })

  it('eskirgan, bazadagi yoki bo\'sh seans — null', () => {
    expect(botMining(tel(), AT + MINING_STALE_MS + 1)).toBeNull()
    expect(botMining(tel({ status: 'docked' }), AT)).toBeNull()
    expect(botMining(tel({ extraction: null }), AT)).toBeNull()
    expect(botMining(tel({ extraction: { startedAt: AT, at: AT, items: [] } }), AT)).toBeNull()
    expect(botMining(null, AT)).toBeNull()
  })

  it('soatiga qiymat faqat hozir qazilayotganlar va narxi borlar bo\'yicha', () => {
    const m = botMining(tel(), AT)!
    expect(miningValuePerHour(m, (c, kg) => (c === 'Chalcopyrite' ? kg * 11 : null))).toBeCloseTo(411.6 * 11)
    expect(miningValuePerHour(m, () => null)).toBeNull()
    // qimmat xaridor 1 kg oladi, qolgani 11 ₣ dan: soatlik qiymat uning 500 ₣ iga ko'tarilib ketmaydi
    const thin = miningValuePerHour(m, (c, kg) => (c === 'Chalcopyrite' ? 500 + (kg - 1) * 11 : null))!
    expect(thin).toBeGreaterThan(411.6 * 11)
    expect(thin).toBeLessThan(411.6 * 11 * 1.1)
  })

  it('taymer: yurayotganda 15 s gacha oldinga, to\'xtaganda oxirgi qiymat', () => {
    const m = botMining(tel(), AT)!
    expect(miningElapsed(m, AT + 5000, true)).toBe(383_000)
    expect(miningElapsed(m, AT + 60_000, true)).toBe(393_000)
    expect(miningElapsed(m, AT - 5000, true)).toBe(378_000)
    expect(miningElapsed(m, AT + 5000, false)).toBe(378_000)
  })

  it("yuk ro'yxati to'liqmi: recorder aytadi, eskisida — trum og'irligidan", () => {
    const cargo = [{ code: 'MeteoricIron', amount: 1023 }, { code: 'Iridium', amount: 516 }]
    expect(cargoPartial(tel({ cargoKg: 1000, cargo, cargoFull: false }))).toBe(true)
    expect(cargoPartial(tel({ cargoKg: 3984, cargo, cargoFull: true }))).toBe(false)
    expect(cargoPartial(tel({ cargoKg: 3984, cargo }))).toBe(true)
    // metallar trumda yengil sanaladi: yig'indi katta bo'lishi normal
    expect(cargoPartial(tel({ cargoKg: 600, cargo }))).toBe(false)
    expect(cargoPartial(tel({ cargoKg: 1540, cargo }))).toBe(false)
    // dona itemlar vazni noma'lum
    expect(cargoPartial(tel({ cargoKg: 3984, cargo: [...cargo, { code: 'GeoRadar', amount: 28 }] }))).toBe(false)
    expect(cargoPartial(tel({ cargoKg: 3984, cargo: [], cargoFull: false }))).toBe(false)
  })

  it('formatlar o\'yindagidek', () => {
    expect(formatMiningDuration(378_000)).toBe('06:18')
    expect(formatMiningDuration(3_723_000)).toBe('1:02:03')
    expect(formatMiningDuration(-5)).toBe('00:00')
    expect(formatMiningRate(411.6, 'en-US')).toBe('412')
    expect(formatMiningRate(9.46, 'en-US')).toBe('9.5')
  })
})

import { describe, it, expect, vi } from 'vitest'
import {
  humanizeCode, niceTicks, percentChange, valueDomain, nearestIndex, formatPrice, intlLocale, relativeTime,
  ageParts,
} from './market'

describe('humanizeCode', () => {
  it('CamelCase va raqamni ajratadi', () => {
    expect(humanizeCode('MeteoricIron')).toBe('Meteoric Iron')
    expect(humanizeCode('Drill2')).toBe('Drill 2')
    expect(humanizeCode('Zircon')).toBe('Zircon')
  })
})

describe('percentChange', () => {
  it('foiz va solishtirib bo\'lmaydigan holatlar', () => {
    expect(percentChange(110, 100)).toBeCloseTo(10)
    expect(percentChange(90, 100)).toBeCloseTo(-10)
    expect(percentChange(5, null)).toBeNull()
    expect(percentChange(null, 5)).toBeNull()
    expect(percentChange(5, 0)).toBeNull()
  })
})

describe('niceTicks', () => {
  it('oraliqni qoplaydigan yumaloq qadamlar', () => {
    const t = niceTicks(0.35, 0.41)
    expect(t[0]).toBeLessThanOrEqual(0.35)
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(0.41)
    expect(t).toContain(0.4)
  })
  it('bitta qiymat — atrofida oraliq', () => {
    const t = niceTicks(600, 600)
    expect(t[0]).toBeLessThan(600)
    expect(t[t.length - 1]).toBeGreaterThan(600)
  })
})

describe('valueDomain', () => {
  it('bema\'ni narx (999 999 999 999) shkaladan chiqariladi', () => {
    const d = valueDomain([600, 594.3, 610, 999_999_999_999])
    expect(d).toEqual({ min: 594.3, max: 610, clipped: true })
  })
  it('oddiy qiymatlar o\'zgarmaydi', () => {
    expect(valueDomain([1, 2, 3])).toEqual({ min: 1, max: 3, clipped: false })
    expect(valueDomain([])).toBeNull()
  })
})

describe('nearestIndex', () => {
  it('eng yaqin nuqtani topadi', () => {
    const xs = [0, 10, 20, 30]
    expect(nearestIndex(xs, -5)).toBe(0)
    expect(nearestIndex(xs, 14)).toBe(1)
    expect(nearestIndex(xs, 16)).toBe(2)
    expect(nearestIndex(xs, 99)).toBe(3)
    expect(nearestIndex([], 1)).toBe(-1)
  })
})

describe('formatPrice', () => {
  it('kichik narxda 2 kasr, kattada butun', () => {
    expect(formatPrice(0.38, 'en-US')).toBe('0.38')
    expect(formatPrice(3000, 'en-US')).toBe('3,000')
    expect(formatPrice(null, 'en-US')).toBe('—')
  })
})

describe('ageParts', () => {
  const now = Date.parse('2026-12-06T08:00:00Z')
  const ago = (sec: number) => new Date(now - sec * 1000).toISOString()

  it("relativeTime kabi yaxlitlanadi — yonma-yon '1 ч' va '2 часа назад' chiqmaydi", () => {
    expect(ageParts(ago(30), now)).toEqual({ unit: 'now', n: 0 })
    expect(ageParts(ago(12 * 60 + 40), now)).toEqual({ unit: 'min', n: 13 })
    expect(ageParts(ago(110 * 60), now)).toEqual({ unit: 'hour', n: 2 })
    expect(relativeTime(ago(110 * 60), 'en-US', now)).toBe('2 hours ago')
    expect(ageParts(ago(80 * 60), now)).toEqual({ unit: 'hour', n: 1 })
    expect(ageParts(ago(40 * 3600), now)).toEqual({ unit: 'day', n: 2 })
    // kelajakdagi vaqt (soat farqi) — "hozirgina"
    expect(ageParts(ago(-120), now)).toEqual({ unit: 'now', n: 0 })
  })
})

describe('relativeTime', () => {
  const now = Date.parse('2026-12-06T08:00:00Z')
  const ago = (sec: number) => new Date(now - sec * 1000).toISOString()

  it("o'zbekcha (lotin) — brauzer ICU'siga bog'liq emas", () => {
    // Chrome o'zbekcha ma'lumot bermaydi: Intl "-57 min" qaytaradi — natija baribir to'g'ri bo'lsin
    const spy = vi.spyOn(Intl, 'RelativeTimeFormat').mockImplementation(function () {
      return { format: () => '-57 min' } as unknown as Intl.RelativeTimeFormat
    })
    const uz = intlLocale('uz')
    expect(relativeTime(ago(57 * 60), uz, now)).toBe('57 daqiqa oldin')
    expect(relativeTime(ago(20), uz, now)).toBe('20 soniya oldin')
    expect(relativeTime(ago(0), uz, now)).toBe('hozir')
    expect(relativeTime(ago(3 * 3600), uz, now)).toBe('3 soat oldin')
    expect(relativeTime(ago(86400), uz, now)).toBe('kecha')
    expect(relativeTime(ago(4 * 86400), uz, now)).toBe('4 kun oldin')
    expect(relativeTime(ago(-3 * 3600), uz, now)).toBe('3 soatdan keyin')
    expect(relativeTime(ago(-86400), uz, now)).toBe('ertaga')
    expect(relativeTime(ago(60), intlLocale('uz-cyr'), now)).toBe('1 дақиқа олдин')
    spy.mockRestore()
  })

  it("o'zbekcha (kirill)", () => {
    const cyr = intlLocale('uz-cyr')
    expect(relativeTime(ago(57 * 60), cyr, now)).toBe('57 дақиқа олдин')
    expect(relativeTime(ago(86400), cyr, now)).toBe('кеча')
    expect(relativeTime(ago(-3 * 3600), cyr, now)).toBe('3 соатдан сўнг')
  })

  it("boshqa tillar — Intl orqali, manfiy son ko'rinmaydi", () => {
    expect(relativeTime(ago(57 * 60), intlLocale('en'), now)).toBe('57 minutes ago')
    expect(relativeTime(ago(57 * 60), intlLocale('ru'), now)).not.toMatch(/-/)
  })
})

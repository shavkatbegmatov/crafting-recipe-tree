import { describe, it, expect } from 'vitest'
import { humanizeCode, niceTicks, percentChange, valueDomain, nearestIndex, formatPrice } from './market'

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

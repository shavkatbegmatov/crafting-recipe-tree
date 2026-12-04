import { describe, it, expect } from 'vitest'
import { formatMoney, formatQty, parseDecimal, roundQty } from './decimal'

describe('parseDecimal', () => {
  it('nuqta va vergulni qabul qiladi', () => {
    expect(parseDecimal('27.08')).toBe(27.08)
    expect(parseDecimal('27,08')).toBe(27.08)
    expect(parseDecimal(' 11,28 ')).toBe(11.28)
    expect(parseDecimal('5')).toBe(5)
    expect(parseDecimal('.5')).toBe(0.5)
    expect(parseDecimal('5.')).toBe(5)
  })

  it('minglik bo`shliqlarni e`tiborsiz qoldiradi', () => {
    expect(parseDecimal('5 000')).toBe(5000)
  })

  it('noto`g`ri kiritishni rad etadi', () => {
    expect(parseDecimal('')).toBeNull()
    expect(parseDecimal('abc')).toBeNull()
    expect(parseDecimal('1.2.3')).toBeNull()
    expect(parseDecimal('1,2,3')).toBeNull()
    expect(parseDecimal('1e5')).toBeNull()
    expect(parseDecimal('.')).toBeNull()
  })

  it('manfiy sonni o`qiydi (chegarani chaqiruvchi tekshiradi)', () => {
    expect(parseDecimal('-1')).toBe(-1)
  })
})

describe('roundQty / formatQty', () => {
  it('suzuvchi nuqta qoldig`ini olib tashlaydi', () => {
    // Suv 27.08 kerak, 27 topshirildi: JS'da 27.08 - 27 = 0.0799999999999983
    expect(27.08 - 27).not.toBe(0.08)
    expect(roundQty(27.08 - 27)).toBe(0.08)
    expect(formatQty(0.1 + 0.2)).toBe('0.3')
    expect(formatQty(5)).toBe('5')
  })
})

describe('formatMoney', () => {
  it('minglikni ajratadi va 2 xona kasr qo`yadi', () => {
    expect(formatMoney(5000)).toBe('5 000.00')
    expect(formatMoney(1234567.5)).toBe('1 234 567.50')
    expect(formatMoney(0)).toBe('0.00')
    expect(formatMoney(999)).toBe('999.00')
  })
})

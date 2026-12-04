import { describe, it, expect } from 'vitest'
import type { Contract, ContractRequirement } from '../api/contracts'
import {
  SOON_MS,
  contractProgress,
  contractState,
  deadlineStatus,
  groupContracts,
  isoToLocalInput,
  localInputToIso,
  remainingOf,
  timeLeftParts,
  toCalculatorItems,
  toPayload,
} from './contracts'

const NOW = Date.parse('2026-12-04T10:00:00Z')

function req(itemId: number, required: number, delivered = 0): ContractRequirement {
  return { itemId, requiredQuantity: required, deliveredQuantity: delivered }
}

/** O'yindagi misol: MAREX — Тормозная секция (Вода 27.08, Блок 5, Иридий 11.28). */
function marex(overrides: Partial<Contract> = {}): Contract {
  return {
    id: 1,
    corporation: 'MAREX',
    title: 'Тормозная секция',
    project: 'Грузовая катапульта',
    referenceCode: '18207/23',
    reward: 5000,
    deadline: '2026-12-06T10:00:00Z',
    notes: null,
    completed: false,
    createdAt: '2026-12-04T09:00:00',
    updatedAt: '2026-12-04T09:00:00',
    requirements: [req(1, 27.08), req(2, 5), req(3, 11.28)],
    ...overrides,
  }
}

describe('remainingOf', () => {
  it('qoldiqni suzuvchi nuqta xatosisiz hisoblaydi', () => {
    expect(remainingOf(req(1, 27.08, 10))).toBe(17.08)
    expect(remainingOf(req(1, 27.08, 27))).toBe(0.08) // xom ayirish 0.0799999999999983 beradi
    expect(remainingOf(req(1, 5, 5))).toBe(0)
  })
})

describe('contractProgress', () => {
  it('talab ulushlarining o`rtachasi', () => {
    expect(contractProgress(marex())).toBe(0)
    // Suv to'liq, blok yarmi (2.5/5), iridiy 0 → (1 + 0.5 + 0) / 3
    const c = marex({ requirements: [req(1, 27.08, 27.08), req(2, 5, 2.5), req(3, 11.28)] })
    expect(contractProgress(c)).toBeCloseTo(0.5)
  })

  it('talabsiz kontrakt — 0', () => {
    expect(contractProgress({ requirements: [] })).toBe(0)
  })
})

describe('deadlineStatus / contractState', () => {
  it('muddat holatlari', () => {
    expect(deadlineStatus(null, NOW)).toBe('none')
    expect(deadlineStatus('2026-12-06T10:00:00Z', NOW)).toBe('ok')
    expect(deadlineStatus(new Date(NOW + SOON_MS - 1).toISOString(), NOW)).toBe('soon')
    expect(deadlineStatus('2026-12-04T10:00:00Z', NOW)).toBe('expired')
    expect(deadlineStatus('bad', NOW)).toBe('none')
  })

  it('bajarilgan kontrakt muddati o`tgan bo`lsa ham "completed"', () => {
    expect(contractState(marex({ completed: true, deadline: '2020-01-01T00:00:00Z' }), NOW)).toBe('completed')
    expect(contractState(marex({ deadline: '2020-01-01T00:00:00Z' }), NOW)).toBe('expired')
    expect(contractState(marex({ deadline: null }), NOW)).toBe('active')
  })
})

describe('timeLeftParts', () => {
  it('kun/soat/daqiqaga ajratadi', () => {
    expect(timeLeftParts('2026-12-06T13:25:00Z', NOW)).toEqual({ days: 2, hours: 3, minutes: 25 })
    expect(timeLeftParts('2026-12-04T09:00:00Z', NOW)).toBeNull()
  })
})

describe('groupContracts', () => {
  it('holat bo`yicha guruhlaydi va tartibni saqlaydi', () => {
    const a = marex({ id: 1 })
    const b = marex({ id: 2, deadline: '2020-01-01T00:00:00Z' })
    const c = marex({ id: 3, completed: true })
    const d = marex({ id: 4, deadline: null })
    const g = groupContracts([a, b, c, d], NOW)
    expect(g.active.map((x) => x.id)).toEqual([1, 4])
    expect(g.expired.map((x) => x.id)).toEqual([2])
    expect(g.completed.map((x) => x.id)).toEqual([3])
  })
})

describe('toCalculatorItems', () => {
  it('faqat qolgan miqdorlarni beradi', () => {
    const c = marex({ requirements: [req(1, 27.08, 27.08), req(2, 5, 2), req(3, 11.28)] })
    expect(toCalculatorItems(c)).toEqual([
      { id: 2, quantity: 3 },
      { id: 3, quantity: 11.28 },
    ])
  })
})

describe('toPayload', () => {
  it('server maydonlarini olib tashlaydi va talablarni almashtira oladi', () => {
    const c = marex()
    const p = toPayload(c, [req(1, 27.08, 1)])
    expect(p).toEqual({
      corporation: 'MAREX',
      title: 'Тормозная секция',
      project: 'Грузовая катапульта',
      referenceCode: '18207/23',
      reward: 5000,
      deadline: '2026-12-06T10:00:00Z',
      notes: null,
      requirements: [req(1, 27.08, 1)],
    })
    expect(p).not.toHaveProperty('id')
    expect(p).not.toHaveProperty('completed')
  })
})

describe('datetime-local konvertatsiyasi', () => {
  it('ISO ↔ mahalliy qiymat aylanma konvertatsiyasi bir xil vaqtni beradi', () => {
    const iso = '2026-12-06T08:30:00.000Z'
    const local = isoToLocalInput(iso)
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
    expect(localInputToIso(local)).toBe(iso)
  })

  it('bo`sh qiymatlar', () => {
    expect(isoToLocalInput(null)).toBe('')
    expect(localInputToIso('')).toBeNull()
  })
})

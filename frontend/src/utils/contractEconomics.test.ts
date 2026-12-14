import { describe, it, expect } from 'vitest'
import type { Contract } from '../api/contracts'
import type { GameStorage } from '../api/gameStorage'
import type { HubBook } from './trade'
import { buildStockMap, evaluateContract, toMissingCalculatorItems } from './contractEconomics'

const names = (name: string) => ({ name, nameUz: name, nameEn: name, nameUzCyr: name })
const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
const quote = (itemId: number, code: string, asks: ReturnType<typeof order>[]) => ({
  code,
  ...names(code),
  asks,
  bids: [],
  pieces: false,
  itemId,
  imageUrl: null,
  index: null,
  bestAsk: asks[0]?.price ?? null,
  bestBid: null,
  askVolumeKg: asks.reduce((s, o) => s + o.amountKg, 0) || null,
  bidVolumeKg: null,
  prevAsk: null,
  prevBid: null,
})

function sampleContract(over: Partial<Contract> = {}): Contract {
  return {
    id: 1,
    corporation: 'MAREX',
    title: 'Тормозная секция',
    project: null,
    referenceCode: null,
    reward: 5000,
    deadline: '2026-12-16T10:00:00Z',
    notes: null,
    completed: false,
    createdAt: '2026-12-14T10:00:00Z',
    updatedAt: '2026-12-14T10:00:00Z',
    requirements: [
      { itemId: 1, requiredQuantity: 100, deliveredQuantity: 0 },
      { itemId: 2, requiredQuantity: 10, deliveredQuantity: 2 },
    ],
    ...over,
  }
}

const HUBS: HubBook[] = [
  {
    id: 'dia',
    name: 'Диа',
    capturedAt: '2026-12-14T10:00:00Z',
    items: [
      quote(1, 'Water', [order(10, 80), order(12, 100)]),
      quote(2, 'Block', [order(200, 10)]),
    ],
  },
]

describe('buildStockMap', () => {
  it('barcha bazalar omborlarini birlashtiradi va manbalarni miqdor bo\'yicha tartiblaydi', () => {
    const storages: GameStorage[] = [
      {
        baseId: 'b1',
        baseName: 'Dia',
        home: true,
        capturedAt: '2026-12-14T10:00:00Z',
        items: [{ code: 'Water', amountKg: 30, pieces: false, itemId: 1, ...names('Water'), imageUrl: null }],
      },
      {
        baseId: 'b2',
        baseName: 'Mareks',
        home: false,
        capturedAt: '2026-12-14T10:00:00Z',
        items: [{ code: 'Water', amountKg: 70, pieces: false, itemId: 1, ...names('Water'), imageUrl: null }],
      },
    ]
    const stock = buildStockMap(storages, [{ itemId: 1, quantity: 999 }])
    expect(stock.get(1)).toEqual({
      total: 100,
      sources: [
        { baseName: 'Mareks', qty: 70 },
        { baseName: 'Dia', qty: 30 },
      ],
    })
  })

  it('o\'yin ombori bo\'lmasa foydalanuvchi inventariga tayanadi', () => {
    const stock = buildStockMap([], [{ itemId: 2, quantity: 5 }])
    expect(stock.get(2)).toEqual({ total: 5, sources: [] })
  })
})

describe('evaluateContract & toMissingCalculatorItems', () => {
  it('to\'liq zaxira, qisman yetishmovchilik va sof foydani hisoblaydi', () => {
    const c = sampleContract()
    // 100 Water * (80*10 + 20*12) = 1040; 10 Block * 200 = 2000; jami = 3040; foyda = +1960
    const stock = buildStockMap([], [{ itemId: 1, quantity: 60 }, { itemId: 2, quantity: 8 }])
    const ev = evaluateContract(c, stock, HUBS)

    expect(ev.readyFromStock).toBe(false)
    expect(ev.hasAnyCovered).toBe(true)
    expect(ev.hasPartialDelivery).toBe(true)
    expect(ev.coveredItems).toBe(1) // 2-itemdan qolgan 8 ta omborda bor
    expect(ev.totalCost).toBeCloseTo(3040)
    expect(ev.totalComplete).toBe(true)
    expect(ev.netProfit).toBeCloseTo(1960)
    expect(ev.profitPct).toBeCloseTo((1960 / 3040) * 100)
    // Qolgan: 100 Water (1040) + 8 Block (1600) = 2640
    expect(ev.remainingCost).toBeCloseTo(2640)
    // Ombor hisobga olinganda: 40 Water (40*10 = 400), Block 0
    expect(ev.missingCost).toBeCloseTo(400)
    expect(toMissingCalculatorItems(c, stock)).toEqual([{ id: 1, quantity: 40 }])
  })

  it('omborda hammasi bo\'lsa readyFromStock = true va zararli kontraktni manfiy ko\'rsatadi', () => {
    const c = sampleContract({ reward: 2000 })
    const stock = buildStockMap([], [{ itemId: 1, quantity: 100 }, { itemId: 2, quantity: 8 }])
    const ev = evaluateContract(c, stock, HUBS)

    expect(ev.readyFromStock).toBe(true)
    expect(ev.missingCost).toBe(0)
    expect(ev.netProfit).toBeCloseTo(-1040)
    expect(toMissingCalculatorItems(c, stock)).toEqual([])
  })

  it('bozor chuqurligi yetmasa netProfit null bo\'ladi', () => {
    const c = sampleContract({ requirements: [{ itemId: 1, requiredQuantity: 500, deliveredQuantity: 0 }] })
    const ev = evaluateContract(c, new Map(), HUBS)

    expect(ev.totalComplete).toBe(false)
    expect(ev.totalCost).toBeCloseTo(2000) // faqat mavjud 180 kg narxi
    expect(ev.netProfit).toBeNull()
  })
})

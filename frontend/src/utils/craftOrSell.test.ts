import { describe, it, expect } from 'vitest'
import type { MarketItemPrice } from '../api/market'
import type { HubBook } from './trade'
import { craftOrSellAll } from './craftOrSell'

const order = (price: number, amountKg: number | null) => ({ price, amountKg, owner: null, npc: true })
const item = (itemId: number, bids: ReturnType<typeof order>[], pieces = false) =>
  ({ code: `I${itemId}`, itemId, asks: [], bids, pieces } as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[]): HubBook => ({ id, name: id, capturedAt: null, items })

const PRODUCT = 10, ALUMITE = 1, QUARTZ = 2
// 1 dona mahsulotga: 2 kg alumit + 1 kg kvars
const recipes = [{ itemId: PRODUCT, craftTimeSeconds: 60, ingredients: [{ itemId: ALUMITE, quantity: 2 }, { itemId: QUARTZ, quantity: 1 }] }]
const craftable = [{ resultItemId: PRODUCT, maxCraftable: 10 }]

describe('craftOrSellAll', () => {
  it('mahsulot habini yasab sotish ortig\'i bo\'yicha tanlaydi, xomashyo shuncha yasash uchun', () => {
    const hubs = [
      // Марекс: mahsulotning atigi 4 tasini 50 dan oladi; kvarsni oz oladi
      hub('mareks', [item(PRODUCT, [order(50, 4)], true), item(ALUMITE, [order(10, 100)]), item(QUARTZ, [order(5, 3)])]),
      // Диа: 10 tasini ham 30 dan oladi, alumitni oz oladi, kvarsni olmaydi
      hub('dia', [item(PRODUCT, [order(30, 20)], true), item(ALUMITE, [order(12, 5)])]),
    ]
    const v = craftOrSellAll(craftable, recipes, hubs).get(PRODUCT)!
    // Марекс: 4 × 50 = 200; xomashyo 8 kg alumit 80 + 3 kg kvars 15 = 95 → +105
    // Диа: 10 × 30 = 300; xomashyo 20 kg alumit 200 + 3 kg kvars 15 = 215 → +85
    expect(v.hubId).toBe('mareks')
    expect(v.max).toBe(10)
    expect(v.pieces).toBe(true)
    expect(v.sale.qty).toBe(4)
    expect(v.sale.revenue).toBeCloseTo(200)
    expect(v.raw.revenue).toBeCloseTo(95)
    expect(v.gain).toBeCloseTo(105)
    // 4 kg kvarsdan 3 tasigina sotiladi
    expect(v.raw.complete).toBe(false)
    expect(v.raw.hubIds).toEqual(['mareks'])
  })

  it('har ingredient o\'zi eng qimmat sotiladigan habda', () => {
    const hubs = [
      hub('mareks', [item(PRODUCT, [order(50, 100)]), item(ALUMITE, [order(10, 100)]), item(QUARTZ, [order(5, 100)])]),
      hub('dia', [item(ALUMITE, [order(12, 100)])]),
    ]
    const v = craftOrSellAll(craftable, recipes, hubs).get(PRODUCT)!
    // 10 × 50 = 500; alumit 20 kg Диада 240, kvars 10 kg Марексда 50
    expect(v.sale.qty).toBe(10)
    expect(v.raw.revenue).toBeCloseTo(290)
    expect(v.raw.complete).toBe(true)
    expect(v.raw.hubIds).toEqual(['dia', 'mareks'])
    expect(v.gain).toBeCloseTo(210)
  })

  it('xomashyo qimmatroq bo\'lsa — manfiy, eng kam zarar habi', () => {
    const hubs = [
      hub('mareks', [item(PRODUCT, [order(1, 100)]), item(ALUMITE, [order(10, 1000)]), item(QUARTZ, [order(5, 1000)])]),
      hub('dia', [item(PRODUCT, [order(2, 3)])]),
    ]
    const v = craftOrSellAll(craftable, recipes, hubs).get(PRODUCT)!
    // Марекс: 10 − (200 + 50) = −240; Диа: 3 dona 6 − (60 + 15) = −69
    expect(v.hubId).toBe('dia')
    expect(v.gain).toBeCloseTo(-69)
  })

  it('mahsulotga xaridor yo\'q — null; retsept yoki hab yo\'q — hisoblanmaydi', () => {
    const hubs = [hub('mareks', [item(PRODUCT, []), item(ALUMITE, [order(10, 100)])])]
    const res = craftOrSellAll([...craftable, { resultItemId: 77, maxCraftable: 3 }], recipes, hubs)
    expect(res.get(PRODUCT)).toBeNull()
    expect(res.has(77)).toBe(false)
    expect(craftOrSellAll(craftable, recipes, []).size).toBe(0)
  })
})

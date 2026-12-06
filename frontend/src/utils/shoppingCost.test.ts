import { describe, it, expect } from 'vitest'
import type { MarketItemPrice } from '../api/market'
import { buyFrom, type HubBook } from './trade'
import { shoppingCost } from './shoppingCost'

const order = (price: number, amountKg: number | null) => ({ price, amountKg, owner: null, npc: true })
const item = (itemId: number, asks: ReturnType<typeof order>[]) => ({ code: `I${itemId}`, itemId, asks, bids: [] } as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[]): HubBook => ({ id, name: id, capturedAt: null, items })

const ALUMITE = 1, QUARTZ = 2, WATER = 3

describe('buyFrom', () => {
  it('arzon sotuvchilardan boshlab kerakli miqdorgacha oladi', () => {
    // Eng arzon sotuvchi atigi 5 kg sotadi — qolgani qimmatroqdan
    const p = buyFrom([order(3, 100), order(2, 5), order(2.5, 10)], 12)!
    expect(p.qty).toBe(12)
    expect(p.cost).toBeCloseTo(5 * 2 + 7 * 2.5)
    expect(p.highest).toBe(2.5)
    expect(p.orders).toBe(2)
    expect(p.complete).toBe(true)
  })

  it('sotuvchilar yetmasa — borini oladi, to\'liq emas deb belgilaydi', () => {
    const p = buyFrom([order(2, 5), order(4, 3)], 20)!
    expect(p.qty).toBe(8)
    expect(p.cost).toBeCloseTo(10 + 12)
    expect(p.complete).toBe(false)
  })

  it('hajmi noma\'lum yoki sotuvchisiz — null', () => {
    expect(buyFrom([order(2, null), order(3, 0)], 5)).toBeNull()
    expect(buyFrom([], 5)).toBeNull()
  })
})

describe('shoppingCost', () => {
  // Марекс: hammasi bor, lekin kvars qimmat; Диа: kvars arzon, alumit yo'q; Korda: suv oz
  const hubs = [
    hub('mareks', [item(ALUMITE, [order(2.5, 1000)]), item(QUARTZ, [order(20, 50)]), item(WATER, [order(15, 100)])]),
    hub('dia', [item(QUARTZ, [order(14, 10), order(16, 40)]), item(WATER, [order(13, 100)])]),
    hub('korda', [item(ALUMITE, [order(2, 30)]), item(WATER, [order(10, 2)])]),
  ]
  const needs = [
    { itemId: ALUMITE, qty: 40 },
    { itemId: QUARTZ, qty: 20 },
    { itemId: WATER, qty: 5 },
    { itemId: 99, qty: 0 }, // inventarda yetarli — ro'yxatga kirmaydi
  ]

  it('har item uchun eng arzon to\'liq taklif', () => {
    const res = shoppingCost(needs, hubs)
    expect(res.items.map((q) => q.itemId)).toEqual([ALUMITE, QUARTZ, WATER])
    const [alumite, quartz, water] = res.items
    // Kordada arzonroq, lekin atigi 30 kg — to'liq olinadigan Марекс tanlanadi
    expect(alumite.best?.hubId).toBe('mareks')
    expect(alumite.best?.purchase.cost).toBeCloseTo(100)
    expect(alumite.offers.map((o) => o.hubId)).toEqual(['mareks', 'korda'])
    // Диа: 10 × 14 + 10 × 16 = 300 < Марекс 400
    expect(quartz.best?.hubId).toBe('dia')
    expect(quartz.best?.purchase.cost).toBeCloseTo(300)
    expect(water.best?.hubId).toBe('dia')
  })

  it('aralash xarid jami va ishlatilgan hablar', () => {
    const { mixed } = shoppingCost(needs, hubs)
    expect(mixed.cost).toBeCloseTo(100 + 300 + 65)
    expect(mixed.complete).toBe(true)
    expect(mixed.hubIds).toEqual(['mareks', 'dia'])
    expect(mixed.short).toEqual([])
  })

  it('bitta habdan: to\'liq hablar birinchi, keyin kam yetishmaydiganlari', () => {
    const { baskets } = shoppingCost(needs, hubs)
    expect(baskets.map((b) => b.hubId)).toEqual(['mareks', 'dia', 'korda'])
    expect(baskets[0]).toEqual({ hubId: 'mareks', cost: 100 + 400 + 75, missing: [] })
    expect(baskets[1].missing).toEqual([ALUMITE])
    // Korda: alumit 30 kg dan, suv 2 kg dan ortiq yo'q, kvars umuman yo'q
    expect(baskets[2].missing).toEqual([ALUMITE, QUARTZ, WATER])
  })

  it('hech qayerda yetarli bo\'lmasa — eng ko\'p olinadigan hab, to\'liq emas', () => {
    const res = shoppingCost([{ itemId: ALUMITE, qty: 5000 }], hubs)
    expect(res.items[0].best?.hubId).toBe('mareks')
    expect(res.items[0].best?.purchase.qty).toBe(1000)
    expect(res.mixed.complete).toBe(false)
    expect(res.mixed.short).toEqual([ALUMITE])
  })

  it('bozorda umuman yo\'q item', () => {
    const res = shoppingCost([{ itemId: 42, qty: 1 }], hubs)
    expect(res.items[0].best).toBeNull()
    expect(res.mixed).toEqual({ cost: 0, complete: false, hubIds: [], short: [42] })
  })
})

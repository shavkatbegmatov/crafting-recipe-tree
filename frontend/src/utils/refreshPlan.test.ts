import { describe, it, expect } from 'vitest'
import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { refreshPlan } from './refreshPlan'
import { storageSales, tradeRoutes, type HubBook } from './trade'

const NOW = Date.parse('2026-12-14T12:00:00Z')
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString()
const o = (price: number, amountKg: number): MarketOrder => ({ price, amountKg, owner: null, npc: true })
const m = (code: string, asks: MarketOrder[], bids: MarketOrder[]) =>
  ({ code, asks, bids, pieces: false } as unknown as MarketItemPrice)
const hub = (id: string, ageH: number, items: MarketItemPrice[]): HubBook =>
  ({ id, name: id.toUpperCase(), capturedAt: hoursAgo(ageH), items })
const item = (code: string, amountKg: number) => ({ code, amountKg, pieces: false, itemId: null } as GameStorageItem)
const storage = (baseId: string, items: GameStorageItem[], baseName: string | null = null): GameStorage =>
  ({ baseId, baseName, home: false, capturedAt: hoursAgo(1), items })

// Mareks va Dia yangi; Гималии va Эупорие tranzitlari eski (NPC xaridorlar)
const HUBS = [
  hub('mareks', 2, [m('WasteRock', [o(1, 5000)], []), m('Alumite', [o(10, 1000)], [])]),
  hub('dia', 1, [m('WasteRock', [o(1.2, 5000)], []), m('Alumite', [o(12, 1000)], [])]),
  hub('himalia', 170, [m('WasteRock', [], [o(6, 2000)])]),
  hub('euporie', 190, [m('Alumite', [], [o(176, 100)]), m('Water', [], [o(90, 10)])]),
  hub('korda', 180, [m('Quartz', [], [o(9, 10)])]),
]

describe('refreshPlan', () => {
  it("eski hablar — ularga tayangan yo'llar foydasi bo'yicha, item bo'yicha eng yaxshisi; yangilari kirmaydi", () => {
    const plan = refreshPlan(HUBS, tradeRoutes(HUBS), [], NOW)
    // Эупорие: 100 × (176 − 10) = 16 600; Гималии: 2 000 × (6 − 1) = 10 000
    expect(plan.map((t) => t.id)).toEqual(['euporie', 'himalia'])
    const [euporie, himalia] = plan
    // Waste Rock ikki habdan: Mareks'dan (+10 000) va Dia'dan (+9 600) — bir xil xaridorlar, eng yaxshisi olinadi
    expect(himalia.routes).toBe(2)
    expect(himalia.atStake).toBeCloseTo(2000 * (6 - 1))
    expect([himalia.best?.code, himalia.best?.from, himalia.best?.to]).toEqual(['WasteRock', 'mareks', 'himalia'])
    expect(euporie.atStake).toBeCloseTo(100 * (176 - 10))
    expect(euporie.noMarket).toBe(false)
    // Korda'da yo'l ham, ombor ham yo'q — kirmaydi
    expect(plan.some((t) => t.id === 'korda')).toBe(false)
  })

  it("ombor: eski hab yo'lsiz bo'lsa ham kiradi; bozor narxi yo'q bazalar oxirida, ombor qiymati bo'yicha", () => {
    const storages = [
      storage('korda', [item('Quartz', 8)]),
      storage('valetudo', [item('Water', 5), item('WasteRock', 1000)], 'Valetudo Deep'),
      storage('harpalyke', [item('WasteRock', 100)], 'Транзит Гарпалики'),
      storage('dia', [item('Alumite', 50)]),
    ]
    const plan = refreshPlan(HUBS, tradeRoutes(HUBS), storageSales(storages, HUBS), NOW)
    expect(plan.map((t) => t.id)).toEqual(['euporie', 'himalia', 'korda', 'valetudo', 'harpalyke'])

    const korda = plan[2]
    expect([korda.routes, korda.atStake, korda.storageItems, korda.storageValue]).toEqual([0, 0, 1, 72])
    const valetudo = plan[3]
    expect(valetudo).toMatchObject({ name: 'Valetudo Deep', noMarket: true, capturedAt: null, routes: 0, storageItems: 2 })
    // Suv Эупорие'da 90 dan, Waste Rock Гималии'da 6 dan
    expect(valetudo.storageValue).toBeCloseTo(5 * 90 + 1000 * 6)
    expect(plan[4].storageValue).toBeCloseTo(100 * 6)
  })

  it("hammasi yangi va omborlar bozorli bazalarda — bo'sh", () => {
    const fresh = HUBS.slice(0, 2)
    expect(refreshPlan(fresh, tradeRoutes(fresh), storageSales([storage('dia', [item('Alumite', 5)])], fresh), NOW))
      .toEqual([])
  })
})

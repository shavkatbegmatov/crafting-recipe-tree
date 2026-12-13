import { describe, it, expect } from 'vitest'
import type { MarketHubStats, MarketItemPrice, MarketItemStats, MarketOrder } from '../api/market'
import { routeRisk, statsIndex } from './routeRisk'
import { tradeRoutes, type HubBook } from './trade'

const NOW = Date.parse('2026-12-13T12:00:00Z')
const FRESH = '2026-12-13T11:30:00Z'
const OLD = '2026-12-06T17:41:00Z'

const o = (price: number, amountKg: number): MarketOrder => ({ price, amountKg, owner: null, npc: true })
const m = (code: string, asks: MarketOrder[], bids: MarketOrder[]) => ({
  code,
  asks,
  bids,
  itemId: null,
  pieces: false,
  bestAsk: asks.length ? Math.min(...asks.map((x) => x.price)) : null,
  bestBid: bids.length ? Math.max(...bids.map((x) => x.price)) : null,
} as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[], capturedAt = FRESH): HubBook => ({ id, name: id, capturedAt, items })
const st = (code: string, p: Partial<MarketItemStats>): MarketItemStats => ({
  code, hours: 10, snapshots: 5, typicalAsk: null, lowAsk: null, highAsk: null,
  typicalBid: null, lowBid: null, highBid: null, askMoves: 1, bidMoves: 1,
  seenLowAsk: null, seenHighAsk: null, seenLowBid: null, seenHighBid: null, seenHours: 0, ...p,
})
const stats = (baseId: string, items: MarketItemStats[]): MarketHubStats =>
  ({ baseId, from: '2026-11-13T12:00:00Z', hours: 20, snapshots: 5, items })

// Prod, 2026-12-13: Mareks'da Alumite 1,99; Гималии tranziti 7 kun oldin 57,17 ga olgan, undan oldin — 19,74
const mareks = hub('mareks', [
  m('Alumite', [o(1.99, 2000)], []),
  m('CarbonMass', [o(2, 1000)], []),
  m('Salt', [o(100, 50)], []),
])
const gim = hub('gim', [
  m('Alumite', [], [o(57.17, 500), o(40, 1000)]),
  m('CarbonMass', [], [o(130, 200)]),
  m('Salt', [], [o(150, 10)]),
], OLD)
const dia = hub('dia', [m('Alumite', [], [o(2.99, 2000)])])

const routeOf = (hubs: HubBook[], code: string, from: string, to: string) =>
  tradeRoutes(hubs).find((r) => r.code === code && r.from === from && r.to === to)!
const byId = (hubs: HubBook[]) => new Map(hubs.map((h) => [h.id, h]))

describe('routeRisk', () => {
  const hubs = [mareks, gim, dia]

  it('tashriflar orasida narx keskin o\'zgargan — o\'zgaruvchan, eng yomon holatda zarar', () => {
    const r = routeOf(hubs, 'Alumite', 'mareks', 'gim')
    const idx = statsIndex([stats('gim', [st('Alumite', { seenLowBid: 19.74, seenHighBid: 57.17, seenHours: 19 })])])
    const risk = routeRisk(r, byId(hubs), idx, NOW)!
    expect(risk.stability).toBe('volatile')
    expect(risk.sides).toHaveLength(1)
    expect(risk.sides[0]).toMatchObject({ hubId: 'gim', side: 'bid', current: 57.17, low: 19.74, high: 57.17 })
    // Xaridorlar narxi 57,17 → 19,74 tushsa, butun tushum shu nisbatda kamayadi
    expect(risk.worstProfit).toBeCloseTo(r.revenue * (19.74 / 57.17) - r.cost, 6)
    expect(risk.worstProfit!).toBeLessThan(r.profit)
  })

  it('kamida bir kun kuzatilgan va deyarli o\'zgarmagan — barqaror', () => {
    const r = routeOf(hubs, 'CarbonMass', 'mareks', 'gim')
    const idx = statsIndex([stats('gim', [st('Carbon Mass', { seenLowBid: 128, seenHighBid: 132, seenHours: 48 })])])
    const risk = routeRisk(r, byId(hubs), idx, NOW)!
    // Kod belgilarsiz solishtiriladi: statistikada "Carbon Mass"
    expect(risk.stability).toBe('stable')
    expect(risk.worstProfit).toBeCloseTo(r.revenue * (128 / 130) - r.cost, 6)
  })

  it('bir tashrifda (5 daqiqa) ko\'rilgan yoki statistika yo\'q — noma\'lum', () => {
    const r = routeOf(hubs, 'Salt', 'mareks', 'gim')
    const short = routeRisk(r, byId(hubs), statsIndex([stats('gim', [st('Salt', { seenLowBid: 150, seenHighBid: 150, seenHours: 0.09 })])]), NOW)!
    expect(short.stability).toBe('unknown')
    expect(short.worstProfit).toBeCloseTo(r.profit, 6)
    const none = routeRisk(r, byId(hubs), statsIndex([]), NOW)!
    expect(none.stability).toBe('unknown')
    expect(none.worstProfit).toBeNull()
  })

  it('ikkala hab ham yangi — xavf yo\'q', () => {
    expect(routeRisk(routeOf(hubs, 'Alumite', 'mareks', 'dia'), byId(hubs), statsIndex([]), NOW)).toBeNull()
  })

  it('eski habda sotib olinsa — sotuvchilar narxi eng qimmatiga chiqqan holat', () => {
    const oldMareks = { ...mareks, capturedAt: OLD }
    const list = [oldMareks, dia]
    const r = routeOf(list, 'Alumite', 'mareks', 'dia')
    const idx = statsIndex([stats('mareks', [st('Alumite', { seenLowAsk: 1.85, seenHighAsk: 2.5, seenHours: 200 })])])
    const risk = routeRisk(r, byId(list), idx, NOW)!
    expect(risk.sides[0]).toMatchObject({ side: 'ask', current: 1.99, low: 1.85, high: 2.5 })
    expect(risk.stability).toBe('volatile')
    expect(risk.worstProfit).toBeCloseTo(r.revenue - r.cost * (2.5 / 1.99), 6)
  })
})

import { describe, it, expect } from 'vitest'
import type { GameStorage } from '../api/gameStorage'
import type { MarketHubStats, MarketItemPrice, MarketItemStats, MarketOrder } from '../api/market'
import { cheapDeals, flipDeals, richBids } from './deals'
import type { HubBook } from './trade'

const NOW = Date.parse('2026-12-13T12:00:00Z')
const FRESH = '2026-12-13T11:30:00Z'
const OLD = '2026-12-06T08:00:00Z'

const o = (price: number, amountKg: number | null, npc = false): MarketOrder => ({ price, amountKg, owner: null, npc })
const m = (code: string, asks: MarketOrder[], bids: MarketOrder[]) => ({
  code,
  asks,
  bids,
  itemId: null,
  pieces: false,
  bestAsk: asks.length ? Math.min(...asks.map((x) => x.price)) : null,
  bestBid: bids.length ? Math.max(...bids.map((x) => x.price)) : null,
} as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[], capturedAt = FRESH): HubBook =>
  ({ id, name: id, capturedAt, items })
const st = (code: string, p: Partial<MarketItemStats>): MarketItemStats => ({
  code, hours: 100, snapshots: 50, typicalAsk: null, lowAsk: null, highAsk: null,
  typicalBid: null, lowBid: null, highBid: null, askMoves: 5, bidMoves: 5, ...p,
})
const stats = (baseId: string, items: MarketItemStats[]): MarketHubStats =>
  ({ baseId, from: '2026-12-06T12:00:00Z', hours: 168, snapshots: 500, items })

// Марекс, 2026-12-13: Diamond odatda ~208 ga sotiladi, hozir 170; Coltan'ni odatda ~179 ga olishadi, hozir 303
const mareks = hub('mareks', [
  m('Diamond', [o(170, 100), o(180, 50), o(205, 400)], [o(160, 10)]),
  m('Coltan', [o(450, 20)], [o(302.97, 30), o(250, 100), o(150, 500)]),
  m('Ammonia', [o(14.81, 1000)], [o(14.51, 800)]),
  m('Graphite', [o(35, 10)], [o(30, 10)]),
  m('Zircon', [o(108.9, 5)], [o(37.58, 90)]),
])

const MAREKS_STATS = stats('mareks', [
  st('Diamond', { typicalAsk: 208, typicalBid: 199 }),
  st('Coltan', { typicalAsk: 200, typicalBid: 179.22 }),
  st('Ammonia', { typicalAsk: 14.83, typicalBid: 13.91 }),
  // Kam kuzatilgan — odatiy narxga ishonib bo'lmaydi
  st('Graphite', { typicalAsk: 47, typicalBid: 44, hours: 2 }),
  st('Zircon', { typicalAsk: 38, typicalBid: 35.28 }),
])

describe('cheapDeals', () => {
  it('odatdagidan arzon sotuvchilar: chegaragacha hajm, xarajat va odatiy narxdagi potensial', () => {
    const [d, ...rest] = cheapDeals([mareks], [MAREKS_STATS], 10, NOW)
    expect(d.item.code).toBe('Diamond')
    expect(d.discount).toBeCloseTo(((208 - 170) / 208) * 100)
    // Chegara 208 × 0.9 = 187.2: 170 va 180 kiradi, 205 — yo'q
    expect(d.qty).toBe(150)
    expect(d.cost).toBe(170 * 100 + 180 * 50)
    expect(d.upside).toBeCloseTo(150 * 208 - (170 * 100 + 180 * 50))
    // Graphite arzon, lekin statistikasi kam (2 soat)
    expect(rest.map((x) => x.item.code)).not.toContain('Graphite')
  })

  it('chegara oshsa kamroq topiladi; eskirgan hab hisobga olinmaydi', () => {
    expect(cheapDeals([mareks], [MAREKS_STATS], 20, NOW)).toHaveLength(0)
    expect(cheapDeals([{ ...mareks, capturedAt: OLD }], [MAREKS_STATS], 10, NOW)).toHaveLength(0)
  })

  it('hajmi noma\'lum (skrinshot) — savdo ko\'rinadi, hajm 0', () => {
    const shot = hub('mareks', [m('Diamond', [o(150, null)], [])])
    const [d] = cheapDeals([shot], [MAREKS_STATS], 10, NOW)
    expect(d.qty).toBe(0)
    expect(d.upside).toBe(0)
  })
})

describe('richBids', () => {
  const storage: GameStorage[] = [{
    baseId: 'mareks', baseName: 'Mareks', home: true, capturedAt: FRESH,
    items: [{ code: 'Coltan', amountKg: 40, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null }],
  }]

  it('odatdagidan qimmat xaridorlar va ombordagi miqdor', () => {
    const [c, ...rest] = richBids([mareks], [MAREKS_STATS], storage, 10, NOW)
    expect(c.item.code).toBe('Coltan')
    expect(c.premium).toBeCloseTo(((302.97 - 179.22) / 179.22) * 100)
    // Chegara 179.22 × 1.1 = 197.14: 302.97 va 250 kiradi
    expect(c.qty).toBe(130)
    expect(c.revenue).toBeCloseTo(302.97 * 30 + 250 * 100)
    expect(c.extra).toBeCloseTo(302.97 * 30 + 250 * 100 - 130 * 179.22)
    expect(c.stock).toBe(40)
    // Ammonia: 14.51 chegaradan (13.91 × 1.1 ≈ 15.30) past
    expect(rest.map((x) => x.item.code)).not.toContain('Ammonia')
  })

  it('omborda bor itemlar birinchi', () => {
    const hubB = hub('dia', [m('Salt', [], [o(500, 1000)])])
    const rows = richBids([mareks, hubB], [MAREKS_STATS, stats('dia', [st('Salt', { typicalBid: 100 })])], storage, 10, NOW)
    expect(rows.map((r) => r.item.code)).toEqual(['Coltan', 'Salt'])
  })
})

describe('flipDeals', () => {
  it('bid\'dan bir pog\'ona yuqori olib, ask\'dan bir pog\'ona past sotish — marja bo\'yicha', () => {
    const rows = flipDeals([mareks], [MAREKS_STATS], 5, true, NOW)
    const diamond = rows.find((r) => r.item.code === 'Diamond')!
    expect(diamond.buyAt).toBe(160.01)
    expect(diamond.sellAt).toBe(169.99)
    expect(diamond.capped).toBe(false)
    expect(diamond.margin).toBeCloseTo(((169.99 - 160.01) / 160.01) * 100)
    // Ammonia marjasi ~2% — 5% dan kam
    expect(rows.map((r) => r.item.code)).not.toContain('Ammonia')
  })

  it('joriy ask odatdagidan ancha qimmat bo\'lsa — sotish narxi odatiy ask bilan cheklanadi', () => {
    const zircon = flipDeals([mareks], [MAREKS_STATS], 0, true, NOW).find((r) => r.item.code === 'Zircon')!
    expect(zircon.capped).toBe(true)
    expect(zircon.sellAt).toBe(38)
    expect(zircon.buyAt).toBe(37.59)
  })

  it('faol emas (bir tomonda savdo bo\'lmagan) itemlar sukut bo\'yicha yashiriladi', () => {
    const quiet = stats('mareks', [st('Diamond', { typicalAsk: 208, typicalBid: 199, bidMoves: 0 })])
    expect(flipDeals([mareks], [quiet], 5, true, NOW)).toHaveLength(0)
    expect(flipDeals([mareks], [quiet], 5, false, NOW)).toHaveLength(1)
  })
})

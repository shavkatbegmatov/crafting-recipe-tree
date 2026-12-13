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
  typicalBid: null, lowBid: null, highBid: null, askMoves: 5, bidMoves: 5,
  seenLowAsk: null, seenHighAsk: null, seenLowBid: null, seenHighBid: null, seenHours: 100, ...p,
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
  // Dia, 2026-12-13: Water'ni odatda ~15,5 ga olib, ~21 ga sotishadi
  const dia = hub('dia', [m('Water', [o(20.48, 300)], [o(15.99, 500)])])
  const DIA_STATS = stats('dia', [st('Water', { typicalAsk: 21, typicalBid: 15.5 })])

  it('bid\'dan bir pog\'ona yuqori olib, ask\'dan bir pog\'ona past sotish — marja bo\'yicha', () => {
    const [water] = flipDeals([dia], [DIA_STATS], 5, true, NOW)
    expect(water.buyAt).toBe(16)
    expect(water.sellAt).toBe(20.47)
    expect(water.raised).toBe(false)
    expect(water.capped).toBe(false)
    expect(water.margin).toBeCloseTo(((20.47 - 16) / 16) * 100)
    // Ammonia marjasi ~2% — 5% dan kam
    expect(flipDeals([mareks], [MAREKS_STATS], 5, true, NOW).map((r) => r.item.code)).not.toContain('Ammonia')
  })

  it('joriy ask odatdagidan ancha qimmat bo\'lsa — sotish narxi odatiy ask bilan cheklanadi', () => {
    const zircon = flipDeals([mareks], [MAREKS_STATS], 0, true, NOW).find((r) => r.item.code === 'Zircon')!
    expect(zircon.capped).toBe(true)
    expect(zircon.sellAt).toBe(38)
    expect(zircon.buyAt).toBe(37.59)
  })

  it('joriy bid odatdagidan past ("pastki" bid) — xarid odatiy bid bo\'yicha hisoblanadi', () => {
    // Prod, Mareks: Noble Gases'ga hozir 1,00 taklif qilingan, odatda ~248 ga olishadi
    const lowball = hub('mareks', [m('NobleGases', [o(310, 50)], [o(1, 1000)])])
    const [ng] = flipDeals([lowball], [stats('mareks', [st('NobleGases', { typicalAsk: 300, typicalBid: 247.85 })])], 5, true, NOW)
    expect(ng.raised).toBe(true)
    expect(ng.buyAt).toBe(247.85)
    expect(ng.sellAt).toBe(300)
    expect(ng.margin).toBeCloseTo(((300 - 247.85) / 247.85) * 100)
    // Diamond: bid 160, odatda 199 — 199 ga olib 169,99 ga sotib bo'lmaydi
    expect(flipDeals([mareks], [MAREKS_STATS], 0, true, NOW).map((r) => r.item.code)).not.toContain('Diamond')
  })

  it('"o\'lik" kitob (odatiy ask odatiy bid\'dan 3 baravardan qimmat) va bir tomoni noma\'lum item chiqmaydi', () => {
    // Prod, Mareks: Road Sector odatda 10 000 ga sotiladi, 3,03 ga olinadi
    const dead = hub('mareks', [m('RoadSector', [o(10000, 1)], [o(3.03, 5)]), m('Salt', [o(12, 10)], [o(9, 10)])])
    const deadStats = stats('mareks', [
      st('RoadSector', { typicalAsk: 10000, typicalBid: 3.03 }),
      st('Salt', { typicalAsk: 12 }),
    ])
    expect(flipDeals([dead], [deadStats], 0, false, NOW)).toHaveLength(0)
  })

  it('faol emas (bir tomonda savdo bo\'lmagan) itemlar sukut bo\'yicha yashiriladi', () => {
    const quiet = stats('dia', [st('Water', { typicalAsk: 21, typicalBid: 15.5, bidMoves: 0 })])
    expect(flipDeals([dia], [quiet], 5, true, NOW)).toHaveLength(0)
    expect(flipDeals([dia], [quiet], 5, false, NOW)).toHaveLength(1)
  })
})

import { describe, it, expect } from 'vitest'
import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import {
  hubLabel, isStale, matchBooks, sellInto, sortByKey, storageSales, tradeRoutes, type HubBook,
} from './trade'

const o = (price: number, amountKg: number | null): MarketOrder => ({ price, amountKg, owner: null, npc: false })
const m = (code: string, asks: MarketOrder[], bids: MarketOrder[]) =>
  ({ code, asks, bids, pieces: false } as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[], capturedAt = '2026-12-06T08:00:00Z'): HubBook =>
  ({ id, name: id.toUpperCase(), capturedAt, items })

describe('matchBooks', () => {
  it('arzon sotuvchilardan olib qimmat xaridorlarga sotadi, narxlar kesishguncha', () => {
    // Марекс → tranzit, Carbon Mass (2026-12-06 ga yaqin)
    const asks = [o(2.02, 30000), o(1.76, 7630)]
    const bids = [o(261.25, 260), o(241.42, 560), o(1.5, 99999)]
    const r = matchBooks(asks, bids)!
    expect(r.qty).toBeCloseTo(820)
    expect(r.cost).toBeCloseTo(820 * 1.76)
    expect(r.revenue).toBeCloseTo(260 * 261.25 + 560 * 241.42)
    expect([r.buyFrom, r.buyTo, r.buyOrders]).toEqual([1.76, 1.76, 1])
    expect([r.sellFrom, r.sellTo, r.sellOrders]).toEqual([261.25, 241.42, 2])
  })

  it('bir necha sotuvchini qamrab oladi va narx tenglashganda to\'xtaydi', () => {
    const r = matchBooks([o(1, 10), o(2, 10), o(5, 10)], [o(4, 15), o(2, 100)])!
    expect(r.qty).toBe(15)
    expect(r.cost).toBe(10 * 1 + 5 * 2)
    expect(r.revenue).toBe(15 * 4)
    expect(r.buyTo).toBe(2)
    expect(r.sellOrders).toBe(1)
  })

  it('foyda yo\'q, hajmi noma\'lum yoki bo\'sh — null', () => {
    expect(matchBooks([o(5, 10)], [o(4, 10)])).toBeNull()
    expect(matchBooks([o(1, null)], [o(4, 10)])).toBeNull()
    expect(matchBooks([], [o(4, 10)])).toBeNull()
    expect(matchBooks([o(1, 10)], [])).toBeNull()
  })
})

describe('sellInto', () => {
  it('qimmat xaridordan boshlab miqdor tugaguncha sotadi', () => {
    const s = sellInto([o(1, 1000), o(3, 100), o(2, 50)], 120)!
    expect(s.qty).toBe(120)
    expect(s.revenue).toBe(100 * 3 + 20 * 2)
    expect(s.lowest).toBe(2)
    expect(s.orders).toBe(2)
  })

  it('xaridorlar kam bo\'lsa — sotilgan qismi; xaridor yo\'q — null', () => {
    expect(sellInto([o(3, 100)], 500)!.qty).toBe(100)
    expect(sellInto([], 10)).toBeNull()
    expect(sellInto([o(3, null)], 10)).toBeNull()
  })
})

describe('tradeRoutes', () => {
  it('har juftlik alohida, kod belgilarsiz solishtiriladi, foyda bo\'yicha tartiblanadi', () => {
    const hubs = [
      hub('mareks', [m('CarbonMass', [o(1.76, 1000)], [o(1.74, 100)]), m('Water', [o(17, 500)], [])]),
      hub('dia', [m('Carbon Mass', [o(3.99, 1500)], [o(3.17, 570)])], '2026-12-05T22:00:00Z'),
      hub('transit', [m('CarbonMass', [], [o(304.41, 500)]), m('Water', [], [o(246.85, 230)])]),
    ]
    const routes = tradeRoutes(hubs)
    expect(routes.map((r) => `${r.code}:${r.from}>${r.to}`)).toEqual([
      'CarbonMass:mareks>transit',
      'Carbon Mass:dia>transit',
      'Water:mareks>transit',
      'CarbonMass:mareks>dia',
    ])
    const top = routes[0]
    expect(top.qty).toBe(500)
    expect(top.profit).toBeCloseTo(500 * (304.41 - 1.76))
    expect(top.perUnit).toBeCloseTo(304.41 - 1.76)
    expect(top.roi).toBeCloseTo(((304.41 - 1.76) / 1.76) * 100)
    // Diа snapshoti eskiroq — yo'lning yoshi u bo'yicha
    expect(routes[1].oldestAt).toBe('2026-12-05T22:00:00Z')
  })
})

describe('storageSales', () => {
  const item = (code: string, amountKg: number) => ({ code, amountKg, pieces: false, itemId: null } as GameStorageItem)
  const hubs = [
    hub('mareks', [m('CarbonMass', [], [o(1.74, 100), o(1.5, 50000)])]),
    hub('transit', [m('CarbonMass', [], [o(304.41, 500), o(98.24, 490)])]),
  ]

  it('hablar joyida sotishga nisbatan ortig\'i bilan solishtiriladi (bir xil miqdor uchun)', () => {
    const [s] = storageSales([{ baseId: 'mareks', baseName: 'M', items: [item('CarbonMass', 33296)] } as GameStorage], hubs)
    expect(s.options.map((x) => x.hub)).toEqual(['transit', 'mareks'])
    // Tranzit faqat 990 kg oladi, lekin qimmat
    const transit = s.options[0]
    expect(transit.sale.qty).toBe(990)
    expect(transit.sale.revenue).toBeCloseTo(500 * 304.41 + 490 * 98.24)
    // Shu 990 kg ni joyida sotish: 100 × 1,74 + 890 × 1,5
    expect(s.local!.qty).toBe(990)
    expect(s.local!.revenue).toBeCloseTo(100 * 1.74 + 890 * 1.5)
    expect(s.gain).toBeCloseTo(transit.sale.revenue - s.local!.revenue)
    // Joyida hammasi sotiladi, ortig'i yo'q
    expect(s.options[1].sale.qty).toBe(33296)
    expect(s.options[1].gain).toBe(0)
  })

  it('kam miqdorda tranzit yutadi; joyida market yo\'q — farq null; 0 miqdor e\'tiborsiz', () => {
    const sales = storageSales([
      { baseId: 'mareks', baseName: 'M', items: [item('CarbonMass', 600), item('Zircon', 0)] },
      { baseId: 'deep', baseName: 'D', items: [item('CarbonMass', 10), item('Unknown', 5)] },
    ] as GameStorage[], hubs)
    expect(sales).toHaveLength(2)
    const [home, deep] = sales
    expect(home.options[0].hub).toBe('transit')
    expect(home.local!.revenue).toBeCloseTo(100 * 1.74 + 500 * 1.5)
    expect(home.gain).toBeCloseTo(500 * 304.41 + 100 * 98.24 - (100 * 1.74 + 500 * 1.5))
    expect(deep.local).toBeNull()
    expect(deep.gain).toBeNull()
  })
})

describe('yordamchilar', () => {
  it('isStale, hubLabel, sortByKey', () => {
    const now = Date.parse('2026-12-06T12:00:00Z')
    expect(isStale('2026-12-06T07:00:00Z', now)).toBe(false)
    expect(isStale('2026-12-06T05:00:00Z', now)).toBe(true)
    expect(isStale(null, now)).toBe(true)
    expect(hubLabel({ id: 'abc', name: 'Dia' })).toBe('Dia')
    expect(hubLabel({ id: '70a0500000000012', name: null })).toBe('#000012')
    expect(sortByKey([{ v: 1 }, { v: null }, { v: 3 }], (r) => r.v, true).map((r) => r.v)).toEqual([3, 1, null])
  })
})

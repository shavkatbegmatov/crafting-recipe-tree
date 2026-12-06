import { describe, it, expect } from 'vitest'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { amountAtBest, itemMarket } from './itemMarket'
import type { HubBook } from './trade'

const o = (price: number, amountKg: number | null): MarketOrder => ({ price, amountKg, owner: null, npc: true })
const best = (orders: MarketOrder[], max: boolean) =>
  orders.length === 0 ? null : orders.reduce((a, b) => (max ? Math.max(a, b.price) : Math.min(a, b.price)), max ? -Infinity : Infinity)
const m = (code: string, itemId: number | null, asks: MarketOrder[], bids: MarketOrder[]) =>
  ({ code, itemId, asks, bids, bestAsk: best(asks, false), bestBid: best(bids, true), pieces: false } as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[]): HubBook =>
  ({ id, name: id.toUpperCase(), capturedAt: '2026-12-06T08:00:00Z', items })

// Carbon Mass (item 7): Mareks — arzon sotuvchilar, tranzit — qimmat NPC xaridorlar, kod boshqacha yozilgan
const CARBON = 7
const hubs = [
  hub('mareks', [
    m('CarbonMass', CARBON, [o(1.76, 7630), o(2.02, 30000)], [o(1.74, 100), o(1.5, 50000)]),
    // Boshqa item: undan ham foydali yo'l bor, lekin u bu itemga tegishli emas
    m('Graphite', 9, [o(1, 1000)], []),
  ]),
  hub('transit', [
    m('Carbon Mass', CARBON, [], [o(304.41, 500), o(98.24, 490)]),
    m('Graphite', 9, [], [o(5000, 1000)]),
  ]),
  hub('dia', [m('Graphite', 9, [o(2, 10)], [])]),
]

describe('itemMarket', () => {
  it('item itemId bo\'yicha topiladi — kod hablarda boshqacha bo\'lsa ham', () => {
    const r = itemMarket(hubs, CARBON)
    expect(r.quotes.map((q) => [q.hubId, q.price.code])).toEqual([['mareks', 'CarbonMass'], ['transit', 'Carbon Mass']])
  })

  it('eng qimmat xaridor va eng arzon sotuvchi; buyurtmasi yo\'q tomon hisobga kirmaydi', () => {
    const r = itemMarket(hubs, CARBON)
    expect(r.bestBid?.hubId).toBe('transit')
    expect(r.bestBid?.price.bestBid).toBe(304.41)
    // Tranzitda sotuvchi yo'q — eng arzon sotuvchi Mareks'da
    expect(r.bestAsk?.hubId).toBe('mareks')
    expect(r.bestAsk?.price.bestAsk).toBe(1.76)
  })

  it('savdo yo\'li faqat shu item bo\'yicha', () => {
    const r = itemMarket(hubs, CARBON)!
    expect(r.route?.from).toBe('mareks')
    expect(r.route?.to).toBe('transit')
    expect(r.route?.qty).toBeCloseTo(990)
    expect(r.route?.profit).toBeCloseTo(500 * (304.41 - 1.76) + 490 * (98.24 - 1.76))
  })

  it('bitta habda bo\'lsa yo\'l yo\'q; hech qayerda bo\'lmasa — bo\'sh', () => {
    expect(itemMarket([hubs[0]], CARBON).route).toBeNull()
    expect(itemMarket(hubs, 404)).toEqual({ quotes: [], bestBid: null, bestAsk: null, route: null })
    expect(itemMarket([], CARBON).quotes).toEqual([])
  })
})

describe('amountAtBest', () => {
  it('eng yaxshi narxdagi buyurtmalar yig\'indisi', () => {
    expect(amountAtBest([o(5, 10), o(5, 15), o(4, 100)], 5)).toBe(25)
  })

  it('hajm noma\'lum (skrinshot) yoki narx yo\'q — null', () => {
    expect(amountAtBest([o(5, null)], 5)).toBeNull()
    expect(amountAtBest([o(5, 10)], null)).toBeNull()
    expect(amountAtBest([], 5)).toBeNull()
  })
})

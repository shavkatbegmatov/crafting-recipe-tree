import { describe, it, expect } from 'vitest'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { hubSummaries, median, priceMatrix } from './hubCompare'
import type { HubBook } from './trade'

const NOW = Date.parse('2026-12-13T12:00:00Z')
const FRESH = '2026-12-13T11:00:00Z'
const OLD = '2026-12-06T08:00:00Z'

const o = (price: number, amountKg: number, npc = false): MarketOrder => ({ price, amountKg, owner: null, npc })
const m = (code: string, asks: MarketOrder[], bids: MarketOrder[], itemId: number | null = null) => ({
  code,
  asks,
  bids,
  itemId,
  pieces: false,
  bestAsk: asks.length ? Math.min(...asks.map((x) => x.price)) : null,
  bestBid: bids.length ? Math.max(...bids.map((x) => x.price)) : null,
  askVolumeKg: asks.reduce((s, x) => s + (x.amountKg ?? 0), 0) || null,
  bidVolumeKg: bids.reduce((s, x) => s + (x.amountKg ?? 0), 0) || null,
} as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[], capturedAt = FRESH): HubBook =>
  ({ id, name: id.toUpperCase(), capturedAt, items })

// 2026-12-13 ga yaqin: Марекс va Диа jonli, tranzit — faqat NPC xaridorlar, bir hafta eski
const mareks = hub('mareks', [
  m('Diamond', [o(170, 100)], [o(169.56, 50)]),
  m('CarbonMass', [o(2, 1000)], [o(1.83, 500)]),
  m('Hull', [o(500, 3)], []),
])
const dia = hub('dia', [
  m('Diamond', [o(180, 10)], [o(175, 20)], 7),
  m('Carbon Mass', [o(2.1, 300)], [o(1.9, 400)]),
])
const transit = hub('transit', [m('CarbonMass', [], [o(304.41, 500, true), o(98.24, 490, true)])], OLD)

describe('priceMatrix', () => {
  it('itemni kod belgilarsiz birlashtiradi va eng arzon ask, eng qimmat bid habini topadi', () => {
    const rows = priceMatrix([mareks, dia, transit])
    const carbon = rows.find((r) => r.key === 'carbonmass')!
    expect(carbon.hubs).toBe(3)
    expect(carbon.minAsk).toEqual({ hubId: 'mareks', price: 2 })
    expect(carbon.maxBid).toEqual({ hubId: 'transit', price: 304.41 })
    expect(carbon.gap).toBeCloseTo(((304.41 - 2) / 2) * 100)
    expect(carbon.cells.get('transit')!.npcBid).toBe(true)
    expect(carbon.cells.get('mareks')!.npcBid).toBe(false)
  })

  it('nom uchun saytdagi itemga mos kelgan vakilni tanlaydi', () => {
    const diamond = priceMatrix([mareks, dia]).find((r) => r.key === 'diamond')!
    expect(diamond.item.itemId).toBe(7)
    expect(diamond.minAsk?.hubId).toBe('mareks')
    expect(diamond.maxBid?.hubId).toBe('dia')
    // Марекс'da 170 ga olib, Диа'da 175 ga darhol sotish mumkin
    expect(diamond.gap).toBeCloseTo(((175 - 170) / 170) * 100)
  })

  it('narxi yo\'q item va bir tomoni yo\'q holat', () => {
    const rows = priceMatrix([hub('x', [m('Empty', [], []), m('Hull', [o(500, 1)], [])])])
    expect(rows.map((r) => r.key)).toEqual(['hull'])
    expect(rows[0].maxBid).toBeNull()
    expect(rows[0].gap).toBeNull()
  })
})

describe('hubSummaries', () => {
  it('har hab: itemlar, sotuvchi/xaridor, NPC, eng arzon/qimmat soni, spread va eskirganlik', () => {
    const [ma, di, tr] = hubSummaries([mareks, dia, transit], NOW)
    expect(ma).toMatchObject({ items: 3, sellers: 3, buyers: 2, npcBuyers: 0, cheapest: 2, dearest: 0, stale: false })
    // Diamond: (170−169.56)/169.56, CarbonMass: (2−1.83)/1.83 → mediana o'rtachasi
    expect(ma.medianSpread).toBeCloseTo((((170 - 169.56) / 169.56) * 100 + ((2 - 1.83) / 1.83) * 100) / 2)
    expect(di).toMatchObject({ items: 2, cheapest: 0, dearest: 1 })
    expect(tr).toMatchObject({ items: 1, sellers: 0, buyers: 1, npcBuyers: 1, dearest: 1, stale: true, medianSpread: null })
  })

  it('bitta habdagi item "eng arzon" sanalmaydi', () => {
    const [ma] = hubSummaries([mareks], NOW)
    expect(ma.cheapest).toBe(0)
    expect(ma.dearest).toBe(0)
  })
})

describe('median', () => {
  it('toq, juft va bo\'sh', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([])).toBeNull()
  })
})

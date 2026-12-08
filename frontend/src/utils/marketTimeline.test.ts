import { describe, expect, it } from 'vitest'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import {
  barShare, binSnapshots, diffItems, diffOrders, durationParts, nearestSnapshot, parseTimeline, snapshotAt,
  timeAxisTicks,
} from './marketTimeline'

const refs = parseTimeline([
  [10, 1_000, 40, 40, 0],
  [11, 2_000, 40, 3, 0],
  [12, 4_000, 31, 0, 1],
  [13, 8_000, 40, 7, 0],
])

function item(code: string, bestAsk: number | null, bestBid: number | null): MarketItemPrice {
  return {
    code, index: null, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
    bestAsk, bestBid, askVolumeKg: null, bidVolumeKg: null, pieces: false, prevAsk: null, prevBid: null,
    asks: [], bids: [],
  }
}

const order = (price: number, amountKg: number | null, owner: string | null, npc = false): MarketOrder =>
  ({ price, amountKg, owner, npc })

describe('parseTimeline', () => {
  it('ixcham massivni obyektlarga aylantiradi', () => {
    expect(refs[2]).toEqual({ id: 12, t: 4_000, items: 31, changed: 0, volumes: 0, screenshot: true })
    // yangi backend hajm o'zgarishlarini ham beradi
    expect(parseTimeline([[1, 5, 40, 0, 0, 12]])[0]).toMatchObject({ changed: 0, volumes: 12 })
    expect(parseTimeline(undefined)).toEqual([])
  })
})

describe('snapshotAt / nearestSnapshot', () => {
  it('vaqtda amalda bo\'lgan snapshot — undan kech bo\'lmagan eng so\'nggisi', () => {
    expect(snapshotAt(refs, 500)).toBe(-1)
    expect(snapshotAt(refs, 1_000)).toBe(0)
    expect(snapshotAt(refs, 3_999)).toBe(1)
    expect(snapshotAt(refs, 99_000)).toBe(3)
  })

  it('eng yaqin snapshot; teng masofada — oldingisi', () => {
    expect(nearestSnapshot(refs, 0)).toBe(0)
    expect(nearestSnapshot(refs, 2_900)).toBe(1)
    expect(nearestSnapshot(refs, 3_000)).toBe(1)
    expect(nearestSnapshot(refs, 3_100)).toBe(2)
    expect(nearestSnapshot(refs, 50_000)).toBe(3)
    expect(nearestSnapshot([], 1)).toBe(-1)
  })
})

describe('binSnapshots / barShare', () => {
  it('faqat hajm o\'zgargan snapshot ustunni "volumes" deb belgilaydi', () => {
    const v = parseTimeline([[1, 100, 40, 0, 0, 5], [2, 200, 40, 0, 0, 0]])
    expect(binSnapshots(v, 0, 1_000, 100, 50)).toEqual([{ x: 0, max: 0, volumes: true, count: 2 }])
  })

  it('piksel ustunlariga yig\'adi: eng ko\'p o\'zgarish va soni; davrdan tashqarisi tashlanadi', () => {
    const bins = binSnapshots(refs, 0, 10_000, 100, 50)
    expect(bins).toEqual([
      { x: 0, max: 40, volumes: false, count: 3 },
      { x: 50, max: 7, volumes: false, count: 1 },
    ])
    expect(binSnapshots(refs, 1_500, 10_000, 100, 50).reduce((s, b) => s + b.count, 0)).toBe(3)
    expect(binSnapshots(refs, 0, 10_000, 0)).toEqual([])
  })

  it('o\'zgarishsiz ustun past, faqat hajm — biroz balandroq, eng ko\'p narx o\'zgarishi — to\'liq', () => {
    expect(barShare(0, 40)).toBeCloseTo(0.15)
    expect(barShare(0, 40, true)).toBeCloseTo(0.3)
    expect(barShare(1, 40)).toBeGreaterThan(barShare(0, 40, true))
    expect(barShare(40, 40)).toBeCloseTo(1)
    expect(barShare(10, 40)).toBeGreaterThan(barShare(5, 40))
  })
})

describe('diffItems', () => {
  it('narxi o\'zgargan, yangi va yo\'qolgan itemlar; o\'zgarmagani ro\'yxatda yo\'q', () => {
    const prev = [item('A', 10, 9), item('B', 5, 4), item('C', 1, null)]
    const cur = [item('A', 10, 9), item('B', 6, 3.5), item('D', 2, 1)]
    const { changed, removed } = diffItems(cur, prev)
    expect(changed.has('A')).toBe(false)
    expect(changed.get('B')).toMatchObject({ isNew: false, price: true, prevAsk: 5, prevBid: 4, ask: 1, bid: -1 })
    expect(changed.get('D')).toMatchObject({ isNew: true, price: true })
    expect(removed.map((r) => r.code)).toEqual(['C'])
  })

  it('narx yo\'qolsa yoki paydo bo\'lsa ham o\'zgargan (yo\'nalishsiz)', () => {
    const { changed } = diffItems([item('A', null, 9)], [item('A', 10, 9)])
    expect(changed.get('A')).toMatchObject({ isNew: false, price: true, prevAsk: 10, prevBid: 9, ask: 0, bid: 0 })
  })

  it('narx o\'sha, faqat hajm o\'zgargan — price: false, oldingi hajm bilan', () => {
    const prev = [{ ...item('A', 10, 9), askVolumeKg: 100, bidVolumeKg: 50 }]
    const cur = [{ ...item('A', 10, 9), askVolumeKg: 80, bidVolumeKg: 50 }]
    expect(diffItems(cur, prev).changed.get('A')).toMatchObject({
      price: false, ask: 0, bid: 0, prevAskVolume: 100, prevBidVolume: 50,
    })
  })
})

describe('diffOrders', () => {
  it('oldingi snapshot yo\'q — hammasi o\'zgarishsiz', () => {
    const { rows, removed } = diffOrders([order(1, 5, 'Ann')], undefined)
    expect(rows[0]).toMatchObject({ status: 'same', delta: null })
    expect(removed).toEqual([])
  })

  it('yangi, miqdori o\'zgargan, o\'zgarmagan va yo\'qolgan order\'lar', () => {
    const prev = [order(1, 5, 'Ann'), order(2, 10, null, true), order(3, 7, 'Bob'), order(3, 7, 'Bob')]
    const cur = [order(1, 5, 'Ann'), order(2, 4, null, true), order(3, 7, 'Bob'), order(4, 1, 'Eve')]
    const { rows, removed } = diffOrders(cur, prev)
    expect(rows.map((r) => r.status)).toEqual(['same', 'changed', 'same', 'new'])
    expect(rows[1].delta).toBe(-6)
    // ikki bir xil order'dan biri qoldi — ikkinchisi yo'qolgan
    expect(removed).toEqual([order(3, 7, 'Bob')])
  })
})

describe('durationParts', () => {
  it('eng mos birlik; 10 soatgacha bir kasr', () => {
    expect(durationParts(42_000)).toEqual({ unit: 'sec', n: 42 })
    expect(durationParts(8 * 60_000)).toEqual({ unit: 'min', n: 8 })
    expect(durationParts(90 * 60_000)).toEqual({ unit: 'hour', n: 1.5 })
    expect(durationParts(30 * 3_600_000)).toEqual({ unit: 'hour', n: 30 })
    expect(durationParts(5 * 86_400_000)).toEqual({ unit: 'day', n: 5 })
  })
})

describe('timeAxisTicks', () => {
  it('belgilar davr ichida, kenglikka sig\'adi', () => {
    const t0 = Date.UTC(2026, 11, 1)
    const t1 = t0 + 7 * 86_400_000
    const ticks = timeAxisTicks(t0, t1, 700, 'en-US')
    expect(ticks.length).toBeGreaterThan(1)
    expect(ticks.length).toBeLessThanOrEqual(8)
    expect(ticks.every((tk) => tk.t >= t0 && tk.t <= t1 && tk.label.length > 0)).toBe(true)
    expect(timeAxisTicks(t0, t0, 700, 'en-US')).toEqual([])
  })
})

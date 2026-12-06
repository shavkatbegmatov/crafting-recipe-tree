import { describe, it, expect } from 'vitest'
import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketBase, MarketItemPrice } from '../api/market'
import { defaultHub, grandTotal, itemValue, priceIndex, storageTotal } from './storageValue'

const item = (code: string, amountKg: number, pieces = false) =>
  ({ code, amountKg, pieces, itemId: null } as GameStorageItem)
const price = (code: string, bestAsk: number | null, bestBid: number | null) =>
  ({ code, bestAsk, bestBid, askVolumeKg: 1, bidVolumeKg: 1 } as MarketItemPrice)

// Марекс, 2026-12-06 narxlariga yaqin
const index = priceIndex([
  price('WasteRock', 0.88, 0.78),
  price('Road Sector', 10000, 3.03),
  price('Hull', 500, null),
])

describe('itemValue', () => {
  it('miqdor × narx, kod belgilarsiz solishtiriladi', () => {
    const v = itemValue(item('RoadSector', 581, true), index, 'bid')
    expect(v.price).toBe(3.03)
    expect(v.value).toBeCloseTo(581 * 3.03)
    expect(v.spread).toBeCloseTo(10000 / 3.03)
  })

  it('tomonda order yo\'q yoki habda item yo\'q — qiymat noma\'lum', () => {
    expect(itemValue(item('Hull', 19, true), index, 'bid').value).toBeNull()
    expect(itemValue(item('Hull', 19, true), index, 'ask').value).toBe(9500)
    expect(itemValue(item('Zircon', 10), index, 'bid')).toEqual({ price: null, value: null, spread: null })
  })
})

describe('storageTotal / grandTotal', () => {
  it('narxlilar yig\'iladi, narxsizlar alohida sanaladi, 0 miqdor e\'tiborsiz', () => {
    const items = [item('WasteRock', 1000), item('RoadSector', 10, true), item('Hull', 2, true), item('Zircon', 0)]
    const t = storageTotal(items, index, 'bid')
    expect(t.value).toBeCloseTo(1000 * 0.78 + 10 * 3.03)
    expect(t.priced).toBe(2)
    expect(t.unpriced).toBe(1)
  })

  it('barcha omborlar yig\'indisi', () => {
    const storages = [
      { baseId: 'a', items: [item('WasteRock', 100)] },
      { baseId: 'b', items: [item('WasteRock', 50), item('Hull', 1, true)] },
    ] as GameStorage[]
    const t = grandTotal(storages, index, 'ask')
    expect(t.value).toBeCloseTo(150 * 0.88 + 500)
    expect(t.priced).toBe(3)
    expect(t.unpriced).toBe(0)
  })
})

describe('defaultHub', () => {
  const bases = [{ id: 'dia' }, { id: 'mareks' }] as MarketBase[]
  const storages = [{ baseId: 'x', home: false }, { baseId: 'mareks', home: true }] as GameStorage[]

  it('tanlangan hab birinchi, keyin uy bazasi, keyin eng yangisi', () => {
    expect(defaultHub(storages, bases, 'dia')).toBe('dia')
    expect(defaultHub(storages, bases, 'gone')).toBe('mareks')
    expect(defaultHub(storages, bases, null)).toBe('mareks')
    expect(defaultHub([{ baseId: 'x', home: true }] as GameStorage[], bases, null)).toBe('dia')
    expect(defaultHub(storages, [], null)).toBeNull()
  })
})

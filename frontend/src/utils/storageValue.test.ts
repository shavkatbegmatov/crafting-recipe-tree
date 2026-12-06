import { describe, it, expect } from 'vitest'
import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketBase, MarketItemPrice, MarketOrder } from '../api/market'
import { defaultHub, grandTotal, itemValue, priceIndex, storageTotal } from './storageValue'

const item = (code: string, amountKg: number, pieces = false) =>
  ({ code, amountKg, pieces, itemId: null } as GameStorageItem)
const order = (price: number, amountKg: number | null): MarketOrder => ({ price, amountKg, owner: null, npc: true })
const price = (code: string, bestAsk: number | null, bestBid: number | null, bids: MarketOrder[] = []) =>
  ({ code, bestAsk, bestBid, askVolumeKg: 1, bidVolumeKg: 1, asks: [], bids } as unknown as MarketItemPrice)

// Марекс, 2026-12-06 narxlariga yaqin
const index = priceIndex([
  price('WasteRock', 0.88, 0.78, [order(0.78, 500), order(0.5, 100000)]),
  price('Road Sector', 10000, 3.03, [order(3.03, 1000)]),
  price('Hull', 500, null),
  // Skrinshotdan olingan snapshot: buyurtmalar hajmi noma'lum
  price('Graphite', 60, 47, [order(47, null)]),
])

describe('itemValue', () => {
  it('miqdor × narx, kod belgilarsiz solishtiriladi', () => {
    const v = itemValue(item('RoadSector', 581, true), index, 'bid')
    expect(v.price).toBeCloseTo(3.03)
    expect(v.value).toBeCloseTo(581 * 3.03)
    expect(v.spread).toBeCloseTo(10000 / 3.03)
    expect(v.unsold).toBe(0)
  })

  it('darhol sotish: xaridorlar qimmatidan boshlab, hajmi doirasida', () => {
    const v = itemValue(item('WasteRock', 1000), index, 'bid')
    expect(v.value).toBeCloseTo(500 * 0.78 + 500 * 0.5)
    expect(v.price).toBeCloseTo((500 * 0.78 + 500 * 0.5) / 1000)
    // Buyurtma bilan — narxni sotuvchi qo'yadi, hajm cheklamaydi
    expect(itemValue(item('WasteRock', 1000), index, 'ask').value).toBeCloseTo(880)
  })

  it('xaridorlar hammasini olmasa — qoldiq qiymatga kirmaydi', () => {
    const v = itemValue(item('RoadSector', 1500, true), index, 'bid')
    expect(v.value).toBeCloseTo(1000 * 3.03)
    expect(v.unsold).toBe(500)
  })

  it('buyurtma hajmi noma\'lum (skrinshot) — eng yaxshi narx bilan', () => {
    const v = itemValue(item('Graphite', 2671), index, 'bid')
    expect(v.value).toBeCloseTo(2671 * 47)
    expect(v.unsold).toBe(0)
  })

  it('tomonda order yo\'q yoki habda item yo\'q — qiymat noma\'lum', () => {
    expect(itemValue(item('Hull', 19, true), index, 'bid').value).toBeNull()
    expect(itemValue(item('Hull', 19, true), index, 'ask').value).toBe(9500)
    expect(itemValue(item('Zircon', 10), index, 'bid')).toEqual({ price: null, value: null, spread: null, unsold: 0 })
  })
})

describe('storageTotal / grandTotal', () => {
  it('narxlilar yig\'iladi, narxsizlar alohida sanaladi, 0 miqdor e\'tiborsiz', () => {
    const items = [item('WasteRock', 1000), item('RoadSector', 10, true), item('Hull', 2, true), item('Zircon', 0)]
    const t = storageTotal(items, index, 'bid')
    expect(t.value).toBeCloseTo(640 + 10 * 3.03)
    expect(t.priced).toBe(2)
    expect(t.unpriced).toBe(1)
    expect(t.partial).toBe(0)
  })

  it('barcha omborlar yig\'indisi: bir xil item birlashtiriladi', () => {
    const storages = [
      { baseId: 'a', items: [item('WasteRock', 100)] },
      { baseId: 'b', items: [item('WasteRock', 50), item('Hull', 1, true)] },
    ] as GameStorage[]
    const t = grandTotal(storages, index, 'ask')
    expect(t.value).toBeCloseTo(150 * 0.88 + 500)
    expect(t.priced).toBe(2)
    expect(t.unpriced).toBe(0)
  })

  it('o\'sha xaridorlarga ikki marta sotib bo\'lmaydi', () => {
    const storages = [
      { baseId: 'a', items: [item('RoadSector', 800, true)] },
      { baseId: 'b', items: [item('Road Sector', 800, true)] },
    ] as GameStorage[]
    const t = grandTotal(storages, index, 'bid')
    // Har ombor alohida 800 × 3,03 bo'lardi; birga — xaridorlar 1000 tagina oladi
    expect(t.value).toBeCloseTo(1000 * 3.03)
    expect(t.partial).toBe(1)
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

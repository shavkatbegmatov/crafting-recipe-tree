import { describe, it, expect } from 'vitest'
import { alertKey, alertNow, conditionMet, defaultDirection } from './priceAlerts'
import type { HubBook } from './trade'

const price = (code: string, bestAsk: number | null, bestBid: number | null) => ({
  code, bestAsk, bestBid, itemId: 1, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null,
  index: null, pieces: false, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null, asks: [], bids: [],
})

const HUBS: HubBook[] = [
  { id: 'a', name: 'A', capturedAt: null, items: [price('Carbon Mass', 12, 9)] },
  { id: 'b', name: 'B', capturedAt: null, items: [price('CarbonMass', 10, 11)] },
  { id: 'c', name: 'C', capturedAt: null, items: [price('Water', 1, 1)] },
]

const alert = (side: 'bid' | 'ask', direction: 'above' | 'below', threshold: number, baseId: string | null = null) =>
  ({ itemCode: 'CarbonMass', side, direction, threshold, baseId })

describe('priceAlerts', () => {
  it("kod kaliti backend'dagidek: kichik harf, faqat harf va raqam", () => {
    expect(alertKey('Carbon Mass')).toBe('carbonmass')
    expect(alertKey('carbon_mass')).toBe('carbonmass')
  })

  it("shart: 'yuqori' — chegaradan yuqori yoki teng, 'past' — past yoki teng, narx yo'q — bajarilmagan", () => {
    expect(conditionMet(10, 'above', 10)).toBe(true)
    expect(conditionMet(9.99, 'above', 10)).toBe(false)
    expect(conditionMet(10, 'below', 10)).toBe(true)
    expect(conditionMet(null, 'below', 10)).toBe(false)
    expect(defaultDirection('bid')).toBe('above')
    expect(defaultDirection('ask')).toBe('below')
  })

  it('joriy holat: barcha hablardan shartga eng yaqin narx (kod yozilishi farq qilsa ham)', () => {
    // Sotish narxi oshishini kutamiz — eng qimmat xaridor B habda (11)
    expect(alertNow(HUBS, alert('bid', 'above', 11))).toEqual({ price: 11, hubId: 'b', met: true })
    // Xarid narxi tushishini kutamiz — eng arzon sotuvchi B habda (10)
    expect(alertNow(HUBS, alert('ask', 'below', 9))).toEqual({ price: 10, hubId: 'b', met: false })
  })

  it('bitta habga qo\'yilgan shart faqat o\'sha habni ko\'radi; item yo\'q — narx null', () => {
    expect(alertNow(HUBS, alert('bid', 'above', 9, 'a'))).toEqual({ price: 9, hubId: 'a', met: true })
    expect(alertNow(HUBS, alert('bid', 'above', 1, 'c'))).toEqual({ price: null, hubId: null, met: false })
  })
})

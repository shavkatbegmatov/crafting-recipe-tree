import { describe, it, expect } from 'vitest'
import type { CraftItem } from '../api/types'
import { MINERALS, mineralValues, saleRevenue, tripValue } from './miningValue'
import type { HubBook } from './trade'

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, asks: Order[], bids: Order[], itemId: number | null = null) => ({
  code, asks, bids, itemId, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null, pieces: false,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null,
})
const hub = (id: string, items: ReturnType<typeof quote>[]): HubBook => ({ id, name: id, capturedAt: '2026-12-06T18:00:00Z', items })
const item = (id: number, gameCode: string) => ({ id, gameCode, name: gameCode }) as CraftItem

describe('MINERALS', () => {
  it("barcha yo'ldoshlar minerallari, takrorsiz", () => {
    expect(new Set(MINERALS).size).toBe(MINERALS.length)
    expect(MINERALS).toContain('Wolframite')
    expect(MINERALS).toContain('Zircon')
    expect(MINERALS).not.toContain('Plastic')
    // o'yin yo'ldosh ro'yxatida ko'rsatmaydi, lekin bloklardan chiqadi
    expect(MINERALS).toEqual(expect.arrayContaining(['Rhodium', 'Cobaltite']))
    expect(MINERALS).not.toContain('WasteRock')
  })
})

describe('mineralValues', () => {
  // Coltan: tranzitda qimmat, lekin 100 kg xaridor; Mareksda arzonroq, lekin ko'p
  const hubs = [
    hub('transit', [quote('Coltan', [], [order(300, 100), order(50, 100)])]),
    hub('mareks', [quote('Coltan', [order(220, 5000)], [order(190, 5000)], 7)]),
  ]
  const byCode = (amount: number) => new Map(mineralValues([item(7, 'Coltan')], hubs, amount).map((v) => [v.code, v]))

  it('eng yaxshi narxlar: xaridor — eng qimmati, sotuvchi — eng arzoni, shu narxdagi hajm bilan', () => {
    const c = byCode(1000).get('Coltan')!
    expect(c.item?.id).toBe(7)
    expect(c.bestBid).toMatchObject({ hubId: 'transit', price: 300, amount: 100 })
    expect(c.bestAsk).toMatchObject({ hubId: 'mareks', price: 220, amount: 5000 })
    expect(c.sites.map((s) => `${s.satellite.id}:${s.rare}`)).toEqual(['elara:true'])
  })

  it("miqdorni sotish: kichik miqdor — tranzitda, katta miqdor — ko'p oladigan habda", () => {
    // 100 kg: tranzitda 30 000, Mareksda 19 000
    expect(byCode(100).get('Coltan')!.sale).toMatchObject({ hubId: 'transit', sale: { qty: 100, revenue: 30000 } })
    // 1 000 kg: tranzitda faqat 200 kg (35 000), Mareksda 1 000 kg (190 000)
    expect(byCode(1000).get('Coltan')!.sale).toMatchObject({ hubId: 'mareks', sale: { qty: 1000, revenue: 190000 } })
  })

  it("bozorda yo'q mineral — narxsiz; katalogda yo'q bo'lsa item null, kod bo'yicha topiladi", () => {
    const v = byCode(1000)
    expect(v.get('Zircon')).toMatchObject({ item: null, bestBid: null, bestAsk: null, sale: null })
    const other = mineralValues([], [hub('h', [quote('Carbon Mass', [order(2, 10)], [order(1.5, 10)])])], 10)
      .find((m) => m.code === 'CarbonMass')!
    expect(other.item).toBeNull()
    expect(other.bestBid?.price).toBe(1.5)
  })
})

describe('saleRevenue', () => {
  const sale = saleRevenue([
    hub('transit', [quote('Borate', [], [order(2279, 0.15)])]),
    hub('mareks', [quote('Borate', [], [order(70, 5000)]), quote('Salt', [order(5, 10)], [])]),
  ])

  it("buyurtma hajmidan ortig'i sotilmaydi — ko'proq tushadigan hab miqdorga qarab almashadi", () => {
    expect(sale('Borate', 0.1)).toBeCloseTo(227.9)
    expect(sale('Borate', 1)).toBeCloseTo(0.15 * 2279) // 1 kg: tranzit hali ko'proq beradi
    expect(sale('Borate', 1000)).toBe(70000)
  })

  it("kod belgilarsiz solishtiriladi; xaridor yo'q bo'lsa — null", () => {
    expect(sale('borate', 1000)).toBe(70000)
    expect(sale('Salt', 1)).toBeNull()
    expect(sale('Zircon', 1)).toBeNull()
  })

  it("qiymat 1 000 kg aralash yukdagi ulush bo'yicha (backend MiningSaleTest bilan bir xil)", () => {
    const water = saleRevenue([
      hub('transit', [quote('Borate', [], [order(2279, 0.15)])]),
      hub('mareks', [quote('Borate', [], [order(70, 5000)]), quote('Water', [], [order(1, 5000)])]),
    ])
    expect(tripValue([{ code: 'Water', kg: 9 }, { code: 'Borate', kg: 1 }], water)).toBeCloseTo(79)
    expect(tripValue([{ code: 'Salt', kg: 5 }], water)).toBeNull()
    expect(tripValue([], water)).toBeNull()
  })
})

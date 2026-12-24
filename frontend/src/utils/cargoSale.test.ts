import { describe, expect, it } from 'vitest'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { cargoSeller } from './cargoSale'
import { botCargoValue } from './mapBots'
import { saleRevenue } from './miningValue'
import type { HubBook } from './trade'

const bid = (price: number, amountKg: number): MarketOrder => ({ price, amountKg, owner: null, npc: true })
const hub = (id: string, bids: Record<string, MarketOrder[]>, name: string | null = id): HubBook => ({
  id,
  name,
  capturedAt: '2026-12-25T00:00:00Z',
  items: Object.entries(bids).map(([code, orders]) => ({ code, bids: orders, asks: [], pieces: code === 'Block' }) as unknown as MarketItemPrice),
})

const HUBS = [
  hub('Диа', { Rhodium: [bid(80, 1000)], Alumite: [bid(1, 100)] }),
  hub('Эупорие', { Alumite: [bid(200, 500), bid(100, 500)], 'Carbon Mass': [bid(10, 50)] }),
  hub('Пустой', { Water: [bid(5, 10)] }),
]
const CARGO = [
  { code: 'Alumite', amount: 1200 },
  { code: 'Rhodium', amount: 700 },
  { code: 'CarbonMass', amount: 40 },
]

describe('cargoSeller', () => {
  it('butun yuk bitta habda: tushum va xaridorsiz qoladigani, eng foydalisi birinchi', () => {
    const sales = cargoSeller(HUBS)(CARGO)
    expect(sales.map((s) => [s.hubName, s.revenue, s.unsoldKg])).toEqual([
      ['Эупорие', 500 * 200 + 500 * 100 + 400, 200 + 700],
      ['Диа', 700 * 80 + 100, 1100 + 40],
    ])
  })

  it("har mineralni alohida habda sotishdan ko'p bo'lolmaydi", () => {
    const split = botCargoValue(CARGO, saleRevenue(HUBS))!
    expect(split).toBe(150_000 + 56_000 + 400)
    expect(cargoSeller(HUBS)(CARGO)[0].revenue).toBeLessThan(split)
  })

  it("dona itemlar sotiladi, lekin sotilmagani kg ga qo'shilmaydi; nomsiz hab id bilan", () => {
    const sales = cargoSeller([hub('70a05000-000011', { Block: [bid(30, 2)] }, null)])([
      { code: 'Block', amount: 5 },
      { code: 'WasteRock', amount: 12 },
      { code: 'Gun', amount: 1 },
    ])
    expect(sales).toMatchObject([{ hubName: '#000011', revenue: 60, unsoldKg: 12 }])
  })

  it("xaridor bo'lmasa yoki yuk bo'sh bo'lsa — ro'yxat bo'sh", () => {
    expect(cargoSeller(HUBS)([{ code: 'Zircon', amount: 10 }])).toEqual([])
    expect(cargoSeller(HUBS)([])).toEqual([])
    expect(cargoSeller([])(CARGO)).toEqual([])
  })
})

import { describe, it, expect } from 'vitest'
import type { GameStorage } from '../api/gameStorage'
import type { BestHubRow } from './craftProfit'
import { marketFreshness, storageSummary, topCrafts, topRoutes } from './overview'
import type { HubBook, StorageSale, TradeRoute } from './trade'

const storage = (amounts: number[]): GameStorage => ({
  baseId: 'b', baseName: 'B', home: true, capturedAt: '2026-12-06T10:00:00Z',
  items: amounts.map((amountKg, i) => ({
    code: `I${i}`, amountKg, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  })),
})

const sale = (revenue: number, gain: number | null) =>
  ({ options: [{ hub: 'h', sale: { qty: 1, revenue, lowest: 1, orders: 1 }, gain, capturedAt: null }], gain }) as unknown as StorageSale

const row = (id: number, profit: number | null, perHour: number | null, spread: number | null = 1.2) =>
  ({ id, profit, perHour, spread, hubId: 'h' }) as BestHubRow

const route = (code: string, profit: number, from = 'a', to = 'b') => ({ code, profit, from, to }) as TradeRoute

describe('storageSummary', () => {
  it("tushum — har molning eng yaxshi variantidan; boshqa habda qimmatroqlar alohida sanaladi", () => {
    const s = storageSummary([storage([10, 0, 5]), storage([1])], [sale(100, 40), sale(50, null), sale(7, 0.001)])
    expect(s).toEqual({ kinds: 3, sellable: 3, revenue: 157, better: 1, gain: 40 })
  })
})

describe('topCrafts', () => {
  it("soatiga foyda bo'yicha; zarar, vaqt noma'lum va suyuq bo'lmagan bozor chiqarib tashlanadi", () => {
    const rows = [
      row(1, 5, 100),
      row(2, 8, 300),
      row(3, -2, -50),
      row(4, 3, null),
      row(5, 50, 9000, 12), // ask/bid ×12 — narx ishonchsiz
      row(6, 1, 200, null), // xaridor yo'q — spread noma'lum, qoladi
    ]
    expect(topCrafts(rows, 3).map((r) => r.id)).toEqual([2, 6, 1])
  })

  it('keep rad etgan itemlar (masalan, o\'yinda yo\'q) chiqmaydi', () => {
    expect(topCrafts([row(1, 5, 100), row(2, 8, 300)], 3, (id) => id !== 2).map((r) => r.id)).toEqual([1])
  })
})

describe('topRoutes', () => {
  it("foyda bo'yicha, har itemdan bittasi (kod belgilarsiz solishtiriladi)", () => {
    const routes = [
      route('CarbonMass', 500, 'a', 'b'),
      route('Carbon Mass', 400, 'a', 'c'),
      route('Iron', 300),
      route('Copper', 0.001),
      route('Gold', 200),
      route('Tin', 100),
    ]
    expect(topRoutes(routes, 3).map((r) => `${r.code}:${r.to}`)).toEqual(['CarbonMass:b', 'Iron:b', 'Gold:b'])
  })
})

describe('marketFreshness', () => {
  it("hablar soni, eskirganlari va eng yangi snapshot", () => {
    const now = Date.parse('2026-12-06T12:00:00Z')
    const hub = (capturedAt: string | null) => ({ id: String(capturedAt), name: null, capturedAt, items: [] }) as HubBook
    expect(marketFreshness([hub('2026-12-06T11:00:00Z'), hub('2026-12-05T01:00:00Z'), hub(null)], now)).toEqual({
      hubs: 3, stale: 2, latestAt: '2026-12-06T11:00:00Z',
    })
    expect(marketFreshness([], now)).toEqual({ hubs: 0, stale: 0, latestAt: null })
  })
})

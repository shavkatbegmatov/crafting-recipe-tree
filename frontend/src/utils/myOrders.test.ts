import { describe, it, expect } from 'vitest'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import { isMine, myOrders, ownerNames } from './myOrders'
import type { HubBook } from './trade'

const o = (price: number, amountKg: number, owner: string | null, npc = false): MarketOrder => ({ price, amountKg, owner, npc })
const priced = (code: string, asks: MarketOrder[], bids: MarketOrder[] = []) =>
  ({ code, asks, bids, pieces: false } as unknown as MarketItemPrice)
const hub = (id: string, items: MarketItemPrice[]): HubBook => ({ id, name: id.toUpperCase(), capturedAt: null, items })

describe('myOrders', () => {
  it("nik bo'yicha: sotishda eng arzoni, olishda eng qimmati; o'zib ketilganlari birinchi, farq kattasi oldin", () => {
    const hubs = [
      hub('dia', [
        // Alumite: men 2,00 (300) va 2,10 (200); raqib 1,95 (100) — 2,5% ga o'zgan
        priced('Alumite', [o(1.95, 100, 'Rival'), o(2, 300, 'Pilot'), o(2.1, 200, ' pilot ')]),
        // Water: men 5 ga olaman, NPC 4,5 — men eng yaxshi
        priced('Water', [o(9, 10, 'Rival')], [o(5, 1000, 'PILOT'), o(4.5, 5000, 'Federation', true)]),
      ]),
      hub('mareks', [
        // Coltan: raqib 130 ga oladi, men 120 — 8,3% ga o'zgan; 50 kg oldinda
        priced('Coltan', [], [o(130, 20, 'Rival'), o(125, 30, 'Other'), o(120, 5, 'Pilot')]),
        // Salt: teng narx
        priced('Salt', [o(3, 10, 'Rival'), o(3, 10, 'Pilot')]),
        // Gem: raqib yo'q
        priced('Gem', [o(50, 1, 'Pilot')]),
      ]),
    ]
    const rows = myOrders(hubs, 'Pilot')
    expect(rows.map((r) => `${r.item.code}|${r.side}|${r.status}`)).toEqual([
      'Coltan|bid|undercut', 'Alumite|ask|undercut', 'Salt|ask|tied', 'Water|bid|best', 'Gem|ask|best',
    ])
    const alumite = rows[1]
    expect(alumite).toMatchObject({ hubId: 'dia', myPrice: 2, myAmount: 500, myCount: 2, rivalPrice: 1.95, rivalOwner: 'Rival', aheadAmount: 100 })
    expect(alumite.gapPct).toBeCloseTo(2.5)
    const coltan = rows[0]
    expect(coltan.gapPct).toBeCloseTo(8.333, 2)
    expect(coltan.aheadAmount).toBe(50)
    expect(rows[3]).toMatchObject({ rivalPrice: 4.5, rivalNpc: true, aheadAmount: 0 })
    expect(rows[3].gapPct).toBeCloseTo(-10)
    expect(rows[4]).toMatchObject({ rivalPrice: null, gapPct: null })
  })

  it("bo'sh nik — hech narsa; nik solishtirish bo'shliq va harf farqisiz", () => {
    const hubs = [hub('dia', [priced('Alumite', [o(2, 1, 'Pilot')])])]
    expect(myOrders(hubs, '  ')).toEqual([])
    expect(myOrders(hubs, 'pilo')).toEqual([])
    expect(isMine(' PiLoT ', 'pilot')).toBe(true)
    expect(isMine(null, 'pilot')).toBe(false)
  })

  it("ownerNames: faqat o'yinchilar, takrorsiz (harf farqisiz), alifbo tartibida", () => {
    const hubs = [
      hub('dia', [priced('Alumite', [o(2, 1, 'Zed'), o(2, 1, 'Federation', true)], [o(1, 1, 'alpha')])]),
      hub('mareks', [priced('Salt', [o(3, 1, 'ZED'), o(3, 1, null)])]),
    ]
    expect(ownerNames(hubs)).toEqual(['alpha', 'Zed'])
  })
})

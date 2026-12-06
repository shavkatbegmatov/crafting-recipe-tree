import { describe, it, expect } from 'vitest'
import { moveSignal, priceMoves } from './priceMovers'
import type { HubBook } from './trade'

const quote = (code: string, bid: [number | null, number | null], ask: [number | null, number | null]) => ({
  code, asks: [], bids: [], itemId: null, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null,
  pieces: false, bestBid: bid[0], prevBid: bid[1], bestAsk: ask[0], prevAsk: ask[1], askVolumeKg: null, bidVolumeKg: null,
})
const hub = (id: string, items: ReturnType<typeof quote>[]): HubBook => ({ id, name: id, capturedAt: '2026-12-07T08:00:00Z', items })

describe('priceMoves', () => {
  const hubs = [
    // Alumite: xaridorlar 19.74 → 57.17 (+189.6%), sotuvchilar o'zgarmagan
    hub('himalia', [quote('Alumite', [57.17, 19.74], [60, 60]), quote('Water', [50.1, 30.54], [null, 40])]),
    // Coltan: xaridorlar 189.18 → 80.04 (−57.7%); sotuvchilar 100 → 99.5 (−0.5% — kichik, kirmaydi)
    hub('korda', [quote('Coltan', [80.04, 189.18], [99.5, 100])]),
  ]

  it("o'zgarish kattaligi bo'yicha, ikki tomon alohida; kichik o'zgarish va narxsiz tomon kirmaydi", () => {
    const moves = priceMoves(hubs)
    expect(moves.map((m) => `${m.hubId}:${m.item.code}:${m.side}`)).toEqual([
      'himalia:Alumite:bid', 'himalia:Water:bid', 'korda:Coltan:bid',
    ])
    expect(moves[0]).toMatchObject({ prev: 19.74, cur: 57.17, capturedAt: '2026-12-07T08:00:00Z' })
    expect(moves[0].pct).toBeCloseTo(189.6, 1)
    expect(moves[2].pct).toBeCloseTo(-57.69, 1)
  })

  it('chegara foizi sozlanadi', () => {
    expect(priceMoves(hubs, 0.1).some((m) => m.item.code === 'Coltan' && m.side === 'ask')).toBe(true)
    expect(priceMoves(hubs, 100).map((m) => m.item.code)).toEqual(['Alumite'])
    expect(priceMoves([])).toEqual([])
  })

  it("ishora: xaridor qimmatlashsa — sotish, sotuvchi arzonlashsa — sotib olish", () => {
    expect(moveSignal({ side: 'bid', pct: 10 })).toBe('sell')
    expect(moveSignal({ side: 'ask', pct: -10 })).toBe('buy')
    expect(moveSignal({ side: 'bid', pct: -10 })).toBeNull()
    expect(moveSignal({ side: 'ask', pct: 10 })).toBeNull()
  })
})

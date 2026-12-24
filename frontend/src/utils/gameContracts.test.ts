import { describe, expect, it } from 'vitest'
import type { GameActiveContract, GameContractOffer, GameContracts, GameRequirement } from '../api/gameContracts'
import type { StockEntry } from './contractEconomics'
import {
  activeBonus, bestOffer, calculatorLink, companyRows, currentContracts, deliveriesFromStock, evaluateGame, isStale,
  offerRows, parseNeed, pickupPlan, seasonPhase, zoneLink,
} from './gameContracts'
import type { HubBook } from './trade'

const NOW = Date.parse('2026-12-25T12:00:00Z')
const names = (name: string) => ({ name, nameUz: name, nameEn: name, nameUzCyr: name })
const at = (hours: number) => new Date(NOW + hours * 3600_000).toISOString()
const req = (itemId: number | null, required: number, delivered = 0): GameRequirement => ({
  code: `I${itemId}`, itemId, pieces: false, required, delivered,
})
const offer = (company: string, reward: number, requirements: GameRequirement[], project = 'SolarFarm'): GameContractOffer => ({
  stage: {
    company, project, projectName: names(project), template: 'SetAnchors', templateName: names('SetAnchors'),
    hint: null, number: 1,
  },
  requirements, reward, progressDelta: 1, progress: 0, cap: 10, zone: null, fromBaseStorage: true,
  durationSeconds: 86400, objectiveTarget: 0,
})
const data = (over: Partial<GameContracts> = {}): GameContracts => ({
  capturedAt: at(0), offers: [], active: [], companies: [], seasonBoundary: null, seasonEnd: null,
  bonus: { available: false, readyAt: null, coef: 3 }, ...over,
})
const HUBS: HubBook[] = [{
  id: 'h', name: 'H', capturedAt: at(0),
  items: [{
    code: 'I1', ...names('I1'), itemId: 1, imageUrl: null, index: null, pieces: false,
    asks: [{ price: 10, amountKg: 1000, owner: null, npc: true }], bids: [],
    bestAsk: 10, bestBid: null, askVolumeKg: 1000, bidVolumeKg: null, prevAsk: null, prevBid: null,
  }],
}]
const NO_STOCK = new Map<number, StockEntry>()

describe('gameContracts', () => {
  it('muddati tugagan kontrakt tushib qoladi, muddatsizi — yo\'q', () => {
    const c = (instanceId: string, expiresAt: string | null) => ({ instanceId, expiresAt }) as GameActiveContract
    const list = currentContracts(data({ active: [c('a', at(1)), c('b', at(-1)), c('c', null)] }), NOW)
    expect(list.map((x) => x.instanceId)).toEqual(['a', 'c'])
    expect(currentContracts(undefined, NOW)).toEqual([])
  })

  it('bonus faqat birinchi topshirishga', () => {
    expect(activeBonus({ bonusCoef: 3, deliveredCount: 0 })).toBe(3)
    expect(activeBonus({ bonusCoef: 3, deliveredCount: 1 })).toBe(1)
    expect(activeBonus({ bonusCoef: 0, deliveredCount: 0 })).toBe(1)
  })

  it('takliflar: bonus, sof foyda va eng foydalisi', () => {
    const offers = [offer('Marex', 900, [req(1, 50)]), offer('Valtera', 700, [req(1, 10)]),
      offer('Clarion', 5000, [req(null, 1)])]
    const rows = offerRows(data({ offers }), NO_STOCK, HUBS, NOW)
    expect(rows.map((r) => r.economics.netProfit)).toEqual([400, 600, null])   // noma'lum item — foyda ko'rsatilmaydi
    expect(bestOffer(rows)).toBe(1)
    expect(bestOffer(rows.slice(1))).toBeNull()                                // solishtiradigani bitta

    // bonus qayta zaryadlangan (vaqti o'tgan) — mukofot ×3
    const boosted = offerRows(data({ offers, bonus: { available: false, readyAt: at(-1), coef: 3 } }), NO_STOCK, HUBS, NOW)
    expect(boosted.map((r) => [r.bonus, r.economics.netProfit])).toEqual([[3, 2200], [3, 2000], [3, null]])
    const intro = offerRows(data({ offers: [offer('Marex', 20, [req(1, 3)], 'Introduction')],
      bonus: { available: true, readyAt: null, coef: 3 } }), NO_STOCK, HUBS, NOW)
    expect(intro[0].bonus).toBe(1)
  })

  it('topshirilgani va ombordagisi hisobga olinadi', () => {
    const stock = new Map<number, StockEntry>([[1, { total: 25, sources: [] }]])
    const e = evaluateGame([req(1, 50, 10)], 900, stock, HUBS)
    expect(e.requirements.get(1)).toMatchObject({ left: 40, covered: 25, shortfall: 15 })
    expect(e.missingCost).toBe(150)
    expect(evaluateGame([req(1, 20)], 900, stock, HUBS).readyFromStock).toBe(true)
    // katalogda yo'q talab bor — xarajat "kamida", foyda va "hammasi omborda" yo'q
    expect(evaluateGame([req(1, 20), req(null, 1)], 900, stock, HUBS))
      .toMatchObject({ totalCost: 200, totalComplete: false, readyFromStock: false, netProfit: null })
    expect(deliveriesFromStock([req(1, 10)], stock)).toBe(2)
    expect(deliveriesFromStock([req(1, 10), req(2, 1)], stock)).toBe(0)
    expect(deliveriesFromStock([req(null, 10)], stock)).toBeNull()
    expect(deliveriesFromStock([], stock)).toBeNull()
  })

  describe('qayerdan olish', () => {
    const stockOf = (rows: Record<number, Record<string, number>>) =>
      new Map<number, StockEntry>(Object.entries(rows).map(([id, bases]) => [Number(id), {
        total: Object.values(bases).reduce((x, y) => x + y, 0),
        sources: Object.entries(bases).map(([baseName, qty]) => ({ baseName, qty })),
      }]))
    const plan = (reqs: GameRequirement[], stock: Map<number, StockEntry>) =>
      pickupPlan(reqs, evaluateGame(reqs, 0, stock, HUBS))

    it('hammasi bitta bazada bor — zaxirasi ko\'pi oldin, yetmaydigani kirmaydi', () => {
      const stock = stockOf({ 1: { Dia: 30, Marex: 90, Korda: 500 }, 2: { Dia: 40, Marex: 50, Korda: 1 } })
      expect(plan([req(1, 10), req(2, 10)], stock)).toEqual({ bases: ['Marex', 'Dia'], stops: [] })
      // topshirilgan qismi kerak emas, to'liq topshirilgani hisobga kirmaydi
      expect(plan([req(1, 50, 25), req(2, 100, 100)], stock)).toEqual({ bases: ['Korda', 'Marex', 'Dia'], stops: [] })
    })

    it('bitta bazada hammasi yo\'q — kamroq bazaga boriladi, har biridan qoldig\'i', () => {
      const stock = stockOf({ 1: { A: 10, B: 4 }, 2: { A: 10, C: 10 }, 3: { B: 5, C: 1 } })
      expect(plan([req(1, 10), req(2, 10), req(3, 5)], stock)).toEqual({
        bases: [],
        stops: [
          { baseName: 'A', items: [{ code: 'I1', qty: 10, pieces: false }, { code: 'I2', qty: 10, pieces: false }] },
          { baseName: 'B', items: [{ code: 'I3', qty: 5, pieces: false }] },
        ],
      })
      // A'da 1 dan ozgina bor, lekin B'da to'liq yetadi — bo'lib olinmaydi
      const split = stockOf({ 1: { A: 3, B: 28 }, 2: { A: 9 } })
      expect(plan([req(1, 27), req(2, 5)], split)?.stops.map((s) => [s.baseName, s.items.map((i) => [i.code, i.qty])]))
        .toEqual([['A', [['I2', 5]]], ['B', [['I1', 27]]]])
      // bir material ikki bazadan yig'iladi; yetmasa ham borini ko'rsatadi
      expect(plan([req(1, 20)], stock)?.stops.map((s) => [s.baseName, s.items[0].qty])).toEqual([['A', 10], ['B', 4]])
    })

    it('baza ma\'lum bo\'lmasa yoki hech narsa yo\'q bo\'lsa — null; katalogda yo\'q item bitta bazaga yo\'l qo\'ymaydi', () => {
      expect(plan([req(1, 10)], new Map([[1, { total: 50, sources: [] }]]))).toBeNull()
      expect(plan([req(1, 10)], NO_STOCK)).toBeNull()
      expect(plan([req(1, 10, 10)], stockOf({ 1: { A: 50 } }))).toBeNull()
      expect(plan([], NO_STOCK)).toBeNull()
      expect(plan([req(1, 10), req(null, 1)], stockOf({ 1: { A: 50 } }))).toMatchObject({ bases: [], stops: [{ baseName: 'A' }] })
    })
  })

  it('kompaniyalar ulushi va mavsum bosqichi', () => {
    const rows = companyRows([{ code: 'Marex', total: 100, mine: 5 }, { code: 'Clarion', total: 300, mine: 0 }])
    expect(rows.map((r) => [r.code, r.share])).toEqual([['Clarion', 0.75], ['Marex', 0.25]])
    expect(companyRows([{ code: 'Marex', total: 0, mine: 0 }])).toEqual([])
    expect(seasonPhase({ seasonBoundary: at(5), seasonEnd: at(9) }, NOW)).toEqual({ phase: 'active', until: at(5) })
    expect(seasonPhase({ seasonBoundary: at(-5), seasonEnd: at(9) }, NOW)).toEqual({ phase: 'final', until: at(9) })
    expect(seasonPhase({ seasonBoundary: at(-9), seasonEnd: at(-1) }, NOW)).toEqual({ phase: 'over', until: null })
    expect(seasonPhase({ seasonBoundary: null, seasonEnd: null }, NOW)).toBeNull()
  })

  it('havolalar: kalkulyator va xarita', () => {
    const url = new URL(calculatorLink([{ id: 5, quantity: 12.5 }, { id: 7, quantity: 0.1 + 0.2 }], 'Marex — A&B'), 'https://x')
    expect(parseNeed(url.searchParams.get('need'))).toEqual([{ id: 5, quantity: 12.5 }, { id: 7, quantity: 0.3 }])
    expect(url.searchParams.get('for')).toBe('Marex — A&B')
    expect(parseNeed('5:1,5:2,x:1,3:-1,4:0,6')).toEqual([{ id: 5, quantity: 1 }])
    expect(parseNeed(null)).toEqual([])
    expect(zoneLink({ x: -120, y: 45 })).toBe('/map?x=-120&y=45&z=4')
  })

  it('6 soatdan eski ma\'lumot — eskirgan', () => {
    expect(isStale(at(-7), NOW)).toBe(true)
    expect(isStale(at(-1), NOW)).toBe(false)
  })
})

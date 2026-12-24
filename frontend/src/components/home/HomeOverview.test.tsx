import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import HomeOverview from './HomeOverview'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const names = (name: string) => ({ name, nameUz: name, nameEn: name, nameUzCyr: name })
const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, asks: Order[], bids: Order[]) => ({
  code, ...names(code), asks, bids, pieces: false, itemId: null, imageUrl: null, index: null,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null,
  askVolumeKg: asks.reduce((s, o) => s + o.amountKg, 0) || null,
  bidVolumeKg: bids.reduce((s, o) => s + o.amountKg, 0) || null,
  prevAsk: null, prevBid: null,
})
const craftItem = (id: number, code: string, extra: object = {}) => ({
  id, ...names(code), gameCode: code, categoryCode: 'MATERIAL', imageUrl: null, craftTimeSeconds: 60, ...extra,
})

// Mareks: arzon ruda va Plate bozori; tranzit: rudaning qimmat NPC xaridorlari
const fullState = () => ({
  inventory: [{ itemId: 1, quantity: 1000 }],
  craftable: [
    {
      resultItemId: 10, resultItemName: 'Plate', resultItemNameUz: 'Plate', resultItemNameEn: 'Plate', resultItemNameUzCyr: 'Plate',
      categoryCode: 'MATERIAL', imageUrl: null, inGame: true, pieces: true, maxCraftable: 500, fullyCraftable: true,
      completeness: 1, totalIngredients: 1, missingCount: 0, missing: [],
    },
    {
      resultItemId: 12, resultItemName: 'Frame', resultItemNameUz: 'Frame', resultItemNameEn: 'Frame', resultItemNameUzCyr: 'Frame',
      categoryCode: 'MATERIAL', imageUrl: null, inGame: true, pieces: true, maxCraftable: 0, fullyCraftable: false,
      completeness: 0.5, totalIngredients: 1, missingCount: 1, missing: [], chainCraftable: 20, intermediates: [],
    },
  ],
  storages: [{
    baseId: 'mareks', baseName: 'Mareks', home: true, capturedAt: new Date().toISOString(),
    items: [{ code: 'Ore', amountKg: 100, pieces: false, itemId: 1, ...names('Ore'), imageUrl: null }],
  }],
  hubs: [
    {
      id: 'mareks', name: 'Mareks', capturedAt: new Date().toISOString(),
      items: [
        quote('Ore', [order(10, 1000)], [order(9, 100)]),
        quote('Plate', [order(50, 10)], [order(40, 10)]),
        quote('Ghost', [order(100, 10)], [order(90, 10)]),
      ],
    },
    { id: 'transit', name: 'Transit', capturedAt: new Date().toISOString(), items: [quote('Ore', [], [order(30, 200)])] },
  ],
  contracts: [] as unknown[],
  game: undefined as unknown,
})

const state = vi.hoisted(() => ({ current: null as unknown as ReturnType<typeof fullState> }))

vi.mock('../../hooks/useItems', () => ({
  useItems: () => ({
    data: [
      craftItem(1, 'Ore', { categoryCode: 'RAW' }),
      craftItem(10, 'Plate', { pieces: true }),
      craftItem(11, 'Ghost', { inGame: false }),
    ],
    isLoading: false,
  }),
  useCategories: () => ({ data: [] }),
}))
vi.mock('../../hooks/useRecipeBook', () => ({
  useRecipeBook: () => ({
    data: [
      { itemId: 10, craftTimeSeconds: 60, ingredients: [{ itemId: 1, quantity: 2 }] },
      { itemId: 11, craftTimeSeconds: 60, ingredients: [{ itemId: 1, quantity: 1 }] },
    ],
    isLoading: false,
  }),
}))
vi.mock('../../hooks/useInventory', () => ({
  useInventory: () => ({ data: state.current.inventory, isLoading: false }),
}))
vi.mock('../../hooks/useCraftable', () => ({
  useCraftable: (materials: unknown[]) => ({
    data: materials.length > 0 ? state.current.craftable : undefined, isLoading: false, isError: false,
  }),
}))
vi.mock('../../hooks/useGameStorage', () => ({
  useGameStorage: () => ({ data: state.current.storages, isLoading: false }),
}))
vi.mock('../../hooks/useMarket', () => ({
  useMarketHubs: () => ({ hubs: state.current.hubs, loading: false, someFailed: false }),
}))
vi.mock('../../hooks/useContracts', () => ({
  useContracts: () => ({ data: state.current.contracts, isLoading: false }),
}))

vi.mock('../../hooks/useGameContracts', () => ({
  useGameContracts: () => ({ data: state.current.game, isLoading: false }),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.current = fullState()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = () =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <HomeOverview />
      </MemoryRouter>,
    )
  })

const text = () => (host.textContent ?? '').replace(/\s+/g, ' ')
const tile = (title: string) =>
  [...host.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent === title)
const hrefs = (el: Element | undefined) => [...(el?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))

describe('HomeOverview', () => {
  it('market yangiligi va har blok — o\'z sahifasiga havola', () => {
    render()
    expect(text()).toContain('Market: 2 hubs, updated')
    expect(text()).not.toContain('stale')
    expect(hrefs(tile('Craft from inventory'))[0]).toBe('/inventory')
    expect(hrefs(tile('In-game storage'))[0]).toBe('/trade?mode=storage')
    expect(hrefs(tile('Most profitable crafts'))[0]).toBe('/profit')
    expect(hrefs(tile('Trade routes'))[0]).toBe('/trade')
  })

  it('inventardan: hoziroq yasaladiganlar va oraliqlar orqali yasaladiganlar', () => {
    render()
    const t = (tile('Craft from inventory')?.textContent ?? '').replace(/\s+/g, ' ')
    expect(t).toContain('1ready to craft')
    expect(t).toContain('1 more — via intermediate items')
    expect(t).toContain('Plate500 pcs')
    expect(t).not.toContain('Frame')
  })

  it("ombor: eng foydali habda sotish tushumi va boshqa habda qimmatroqlar", () => {
    render()
    const t = (tile('In-game storage')?.textContent ?? '').replace(/\s+/g, ' ')
    // 100 kg ruda tranzitda 30 dan; joyida (Mareks) 9 dan — ortig'i 2 100
    expect(t).toContain('≈ 3,000₣')
    expect(t).toContain('Items: 1 · with buyers: 1')
    expect(t).toContain('Sells higher at another hub: 1 — +2,100 ₣')
  })

  it("foydali craft: soatiga foyda bilan, o'yinda yo'q item chiqmaydi", () => {
    render()
    const t = (tile('Most profitable crafts')?.textContent ?? '').replace(/\s+/g, ' ')
    // Plate: 50 − 2×10 = 30 ₣, 60 s → 1 800 ₣/soat
    expect(t).toContain('Plate')
    expect(t).toContain('Mareks')
    expect(t).toContain('+1,800 ₣/h')
    expect(t).not.toContain('Ghost')
  })

  it("savdo yo'li: qayerdan qayerga va foyda; havola savdo sahifasida shu yo'lni ochadi", () => {
    render()
    const el = tile('Trade routes')
    const t = (el?.textContent ?? '').replace(/\s+/g, ' ')
    // 200 kg: 10 dan olib 30 dan sotish
    expect(t).toContain('Ore')
    expect(t).toContain('Mareks → Transit')
    expect(t).toContain('+4,000 ₣')
    expect(hrefs(el)).toContain('/trade?from=mareks&to=transit&q=Ore')
  })

  it("ma'lumot yo'q: bo'sh inventar, ombor bloki yo'q, market yozilmagan", () => {
    state.current = { ...fullState(), inventory: [], storages: [], hubs: [] }
    render()
    expect(text()).toContain('Inventory is empty — add your materials')
    expect(tile('In-game storage')).toBeUndefined()
    expect(text().match(/No market prices recorded yet/g)).toHaveLength(2)
    expect(text()).not.toContain('Market: ')
  })

  it('eskirgan hab narxlari belgilanadi', () => {
    state.current.hubs[1].capturedAt = '2026-01-01T00:00:00Z'
    render()
    expect(text()).toContain('stale: 1')
  })

  it('faol kontraktlar bo\'lsa Svodkada ko\'rinadi', () => {
    state.current.contracts = [{
      id: 1,
      corporation: 'MAREX',
      title: 'Brake Section',
      project: null,
      referenceCode: null,
      reward: 5000,
      deadline: new Date(Date.now() + 5 * 3600_000).toISOString(),
      notes: null,
      completed: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      requirements: [{ itemId: 1, requiredQuantity: 100, deliveredQuantity: 50 }],
    }]
    render()
    const el = tile('Active contracts')
    expect(el).toBeDefined()
    const content = (el?.textContent ?? '').replace(/\s+/g, ' ')
    expect(content).toContain('MAREX — Brake Section')
    expect(content).toContain('50%')
    expect(hrefs(el)).toContain('/contracts')
  })

  it('o\'yindagi kontrakt ham chiqadi, muddati o\'tgani — yo\'q', () => {
    const contract = (instanceId: string, template: string, hours: number) => ({
      instanceId, stage: { company: 'Marex', templateName: names(template) }, progressPct: 25,
      expiresAt: new Date(Date.now() + hours * 3600_000).toISOString(),
    })
    state.current.game = { active: [contract('a', 'Pour Foundation', 5), contract('b', 'Old stage', -1)] }
    render()
    const content = tile('Active contracts')?.textContent ?? ''
    expect(content).toContain('Marex — Pour Foundation')
    expect(content).toContain('25%')
    expect(content).not.toContain('Old stage')
  })
})

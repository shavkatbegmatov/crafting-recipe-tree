import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import ProcessingPanel from './ProcessingPanel'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, itemId: number, asks: Order[], bids: Order[], pieces = false) => ({
  code, asks, bids, itemId, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null, pieces,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null,
  prevAsk: null, prevBid: null,
})

const COLTAN = 1, WATER = 2
const item = (id: number, code: string) => ({ id, gameCode: code, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null })
const ITEMS = [item(COLTAN, 'Coltan'), item(WATER, 'Water'), ...Array.from({ length: 10 }, (_, i) => item(100 + i, `Product${i}`))]
// Product0..9: har biri 1 kg Coltan + 1 kg Water; narxi 100 + i × 20
const RECIPES = Array.from({ length: 10 }, (_, i) => ({
  itemId: 100 + i, craftTimeSeconds: 120, ingredients: [{ itemId: COLTAN, quantity: 1 }, { itemId: WATER, quantity: 1 }],
}))

const state = vi.hoisted(() => ({ user: { id: 1 } as { id: number } | null, hubs: [] as unknown[] }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('../../hooks/useItems', () => ({ useItems: () => ({ data: ITEMS, isLoading: false }) }))
vi.mock('../../hooks/useRecipeBook', () => ({ useRecipeBook: () => ({ data: RECIPES, isLoading: false }) }))
vi.mock('../../hooks/useMarket', () => ({ useMarketHubs: () => ({ hubs: state.hubs, loading: false, someFailed: false }) }))

const HUBS = [
  {
    id: 'mareks', name: 'Mareks', capturedAt: new Date().toISOString(),
    items: [
      quote('Coltan', COLTAN, [order(220, 5000)], [order(190, 800)]),
      quote('Water', WATER, [order(10, 9999)], []),
      ...Array.from({ length: 10 }, (_, i) => quote(`Product${i}`, 100 + i, [], [order(100 + i * 20, 30)], i === 9)),
    ],
  },
]

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.user = { id: 1 }
  state.hubs = HUBS
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (itemId = COLTAN) =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ProcessingPanel itemId={itemId} />
      </MemoryRouter>,
    )
  })

const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())

describe('ProcessingPanel', () => {
  it("xom sotish narxi va eng foydali mahsulotlar — birinchi 8 tasi, qolgani tugma bilan", () => {
    render()
    expect(host.textContent).toContain('Sell or process')
    expect(host.querySelector('[data-testid="processing-raw"]')?.textContent).toContain('190.00 ₣/kg')
    expect(host.querySelector('[data-testid="processing-raw"]')?.textContent).toContain('up to 800 kg')

    const r = rows()
    expect(r).toHaveLength(8)
    // Product9: (280 − 10) / 1 = 270 ₣ — xom sotishdan +42.1%; dona bilan sotiladi
    expect(r[0]).toMatch(/^Product91 kg per 1 pcs270\.00 ₣\+42\.1% vs selling raw280\.00 ₣\/pcsMareks· up to 30 pcs10\.00 ₣2m$/)
    expect(host.querySelector('tbody a')?.getAttribute('href')).toBe('/items/109')

    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Show all'))!.click())
    // Product0: 100 − 10 = 90 — xom sotishdan arzon
    expect(rows()).toHaveLength(10)
    expect(rows()[9]).toContain('90.00 ₣-52.6% vs selling raw')
  })

  it("tizimga kirmagan yoki item retseptlarda ishlatilmasa — panel yo'q", () => {
    render(105)
    expect(host.textContent).toBe('')
    state.user = null
    render()
    expect(host.textContent).toBe('')
  })
})

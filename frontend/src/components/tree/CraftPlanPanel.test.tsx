import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import CraftPlanPanel from './CraftPlanPanel'
import { formatPrice } from '../../utils/market'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const auth = { user: { id: 1 } as { id: number } | null }
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }))
vi.mock('../../hooks/useInventory', () => ({ useInventory: () => ({ data: [] }) }))
vi.mock('../../hooks/useItems', () => ({ useCategories: () => ({ data: [] }) }))
vi.mock('../../hooks/useCraft', () => ({ useCraftBulk: () => ({ mutate: vi.fn(), isPending: false, data: undefined }) }))

const entry = (itemId: number, name: string, needed: number, have = 0) => ({
  itemId, name, nameUz: name, nameEn: name, nameUzCyr: name, categoryCode: 'RAW', imageUrl: null,
  needed, have, toProcure: Math.max(0, needed - have),
})

// Geo Radar: 2 kg kvars, 1 kg olmos, 4 kg suv (suv inventarda yetarli)
vi.mock('../../hooks/useCraftPlan', () => ({
  useCraftPlan: () => ({
    isLoading: false,
    data: {
      targetItemId: 9, targetItemName: 'Geo Radar', targetItemNameUz: 'Geo Radar', targetItemNameEn: 'Geo Radar',
      targetItemNameUzCyr: 'Geo Radar', targetQuantity: 1,
      steps: [{ stepNumber: 1, itemId: 9, name: 'Geo Radar', nameUz: 'Geo Radar', nameEn: 'Geo Radar', nameUzCyr: 'Geo Radar', categoryCode: 'MODULE', imageUrl: null, quantity: 1, timeSeconds: 65 }],
      shoppingList: [entry(1, 'Quartz', 2), entry(2, 'Diamond', 1), entry(3, 'Water', 4, 10)],
      totalTimeSeconds: 65,
      parallelTimeSeconds: 65,
    },
  }),
}))

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
const book = (itemId: number, asks: ReturnType<typeof order>[]) => ({ code: `I${itemId}`, itemId, asks, bids: [] })
const hubs = {
  value: [] as { id: string; name: string; capturedAt: string; items: ReturnType<typeof book>[] }[],
}
vi.mock('../../hooks/useMarket', () => ({
  useMarketHubs: (enabled: boolean) => ({ hubs: enabled ? hubs.value : [], loading: false, someFailed: false }),
}))

const fresh = () => new Date().toISOString()
const old = () => new Date(Date.now() - 10 * 3600_000).toISOString()

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  auth.user = { id: 1 }
  // Mareks: kvars arzon (lekin 1 kg dan keyin qimmatlashadi), olmos qimmat; Dia (eski narx): olmos arzon
  hubs.value = [
    { id: 'mareks', name: 'Mareks', capturedAt: fresh(), items: [book(1, [order(14, 1), order(16, 50)]), book(2, [order(200, 5)])] },
    { id: 'dia', name: 'Dia', capturedAt: old(), items: [book(1, [order(20, 50)]), book(2, [order(189, 5)])] },
  ]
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
        <CraftPlanPanel itemId={9} />
      </MemoryRouter>,
    )
  })

const text = () => (host.textContent ?? '').replace(/\s+/g, ' ')
const rowOf = (name: string) =>
  [...host.querySelectorAll('a')].find((a) => a.textContent === name)!.parentElement!.textContent!.replace(/\s+/g, ' ')
const p = (v: number) => formatPrice(v, 'en-US')

describe('CraftPlanPanel — bozordan sotib olish', () => {
  it('har mol qatorida eng arzon hab va order kitobi bo\'yicha narx', () => {
    render()
    // Kvars: Mareksda 1 × 14 + 1 × 16 = 30 (Diada 40)
    expect(rowOf('Quartz')).toContain(`≈ ${p(30)} ₣ · Mareks`)
    expect(rowOf('Diamond')).toContain(`≈ ${p(189)} ₣ · Dia`)
    // Suv inventarda yetarli — narx ko'rsatilmaydi
    expect(rowOf('Water')).not.toContain('≈')
  })

  it('xulosa: aralash xarid, bitta habdan varianti va eski narx ogohlantirishi', () => {
    render()
    expect(text()).toContain('Buying on the market')
    expect(text()).toContain(`Each item from its cheapest hub (Mareks, Dia)${p(219)} ₣`)
    // Bitta habdan: Dia 2 × 20 + 189 = 229 — Mareks'dan (30 + 200 = 230) arzon
    expect(text()).toContain(`Everything in one hub: Dia${p(229)} ₣`)
    expect(text()).toContain('Prices older than 6 hours: Dia')
  })

  it('sotuvda yetmasa — ogohlantirish, bitta habda yo\'qligi', () => {
    hubs.value = [
      { id: 'mareks', name: 'Mareks', capturedAt: fresh(), items: [book(1, [order(14, 5)])] },
      { id: 'dia', name: 'Dia', capturedAt: fresh(), items: [book(2, [order(189, 0.5)])] },
    ]
    render()
    expect(text()).toContain('No single hub has everything')
    expect(text()).toContain('Not enough on sale: Diamond')
    const partial = [...host.querySelectorAll('span[title]')].find((s) => s.textContent?.includes('Dia'))!
    expect(partial.className).toContain('text-amber-400')
    expect(partial.getAttribute('title')).toContain('Only 0.50 on sale')
  })

  it('mehmon uchun bozor narxlari ko\'rsatilmaydi', () => {
    auth.user = null
    render()
    expect(text()).not.toContain('Buying on the market')
    expect(text()).not.toContain('≈')
  })
})

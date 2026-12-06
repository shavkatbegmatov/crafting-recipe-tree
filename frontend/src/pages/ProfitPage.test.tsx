import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import ProfitPage from './ProfitPage'
import { formatPrice } from '../utils/market'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 }, layoutWidth: 'CENTERED' }),
}))

const price = (code: string, ask: number | null, bid: number | null) => ({
  code, itemId: null, bestAsk: ask, bestBid: bid, askVolumeKg: 100, bidVolumeKg: 100,
})

// Марекс — yangi narxlar; Korda — 10 soat oldingi (eskirgan), lekin blok u yerda qimmat
const BOOKS: Record<string, ReturnType<typeof price>[]> = {
  mareks: [price('Alumite', 2.5, 2), price('Block', 9, 7)],
  korda: [price('Alumite', 3, 2.5), price('Block', 20, 15)],
}
const HUBS = [
  { id: 'mareks', name: 'Mareks', capturedAt: new Date().toISOString() },
  { id: 'korda', name: 'Korda', capturedAt: new Date(Date.now() - 10 * 3600_000).toISOString() },
]

// vi.mock yuqoriga ko'tariladi — HUBS/BOOKS faqat chaqiruv paytida o'qiladi
vi.mock('../hooks/useMarket', () => {
  const bases = () => ({ data: HUBS, isLoading: false, isError: false, isSuccess: true })
  return {
    useMarketBases: bases,
    useMarketLatest: (base: string | null) => ({
      data: base ? { capturedAt: HUBS.find((h) => h.id === base)!.capturedAt, items: BOOKS[base] } : undefined,
      isLoading: false,
      isError: false,
    }),
    useMarketHubs: (enabled: boolean) => ({
      bases: bases(),
      hubs: enabled ? HUBS.map((h) => ({ ...h, items: BOOKS[h.id] })) : [],
      loading: false,
      someFailed: false,
    }),
  }
})

const craftItem = (id: number, name: string, gameCode: string, inGame = true) => ({
  id, name, nameUz: name, nameEn: name, nameUzCyr: name, gameCode, inGame,
  categoryCode: 'MATERIAL', imageUrl: null, pieces: false, craftTimeSeconds: 0,
})

vi.mock('../hooks/useItems', () => ({
  useItems: () => ({
    data: [
      craftItem(1, 'Alumite', 'Alumite'),
      craftItem(2, 'Block', 'Block'),
      craftItem(3, 'Electro Osmotic', 'ElectroOsmotic', false),
    ],
    isLoading: false,
    isError: false,
  }),
  useCategories: () => ({ data: [] }),
}))

vi.mock('../hooks/useRecipeBook', () => ({
  useRecipeBook: () => ({
    data: [
      { itemId: 2, craftTimeSeconds: 3, ingredients: [{ itemId: 1, quantity: 2 }] },
      { itemId: 3, craftTimeSeconds: 40, ingredients: [{ itemId: 1, quantity: 20 }] },
    ],
    isLoading: false,
    isError: false,
  }),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (url = '/profit') =>
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[url]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ProfitPage />
      </MemoryRouter>,
    )
  })

const text = () => (host.textContent ?? '').replace(/\s+/g, ' ')
const headers = () => [...host.querySelectorAll('thead th')].map((th) => th.textContent?.trim())
const row = (name: string) =>
  [...host.querySelectorAll('tbody tr')].find((r) => r.querySelector('td')?.textContent?.includes(name))!
const p = (v: number) => formatPrice(v, 'en-US')

describe('ProfitPage — barcha hablar', () => {
  it('sukut bo\'yicha har item uchun eng foydali hab ko\'rsatiladi', () => {
    render()
    expect(headers()).toContain('Best hub')
    // Blok: Марекс'da 9 − 2×2,5 = 4, Kordada 20 − 2×3 = 14 → Korda; ikkala habda ham foydali
    const block = row('Block')
    const hubCell = block.querySelectorAll('td')[1]
    expect(hubCell.textContent).toContain('Korda')
    expect(hubCell.textContent).toContain('+1')
    // Korda narxlari eskirgan — sariq rang bilan
    expect(hubCell.querySelector('button')!.className).toContain('text-amber-400')
    expect(block.textContent).toContain(p(6))
    expect(block.textContent).toContain(p(20))
    expect(text()).toContain('Hubs: 2 (stale: 1)')
    expect(text()).toContain('most profitable hub is chosen')
  })

  it('ochilgan qator tanlangan habdagi ingredient narxlarini ko\'rsatadi', () => {
    render()
    act(() => row('Block').querySelector('button')!.click())
    const breakdown = row('Block').nextElementSibling!
    // Alumite Kordada 3 ₣ — 2 kg uchun 6 ₣
    expect(breakdown.textContent).toContain('Alumite')
    expect(breakdown.textContent).toContain(p(3))
    expect(breakdown.querySelector('a[href^="/market"]')!.getAttribute('href')).toContain('base=korda')
  })

  it('habni bossa — faqat shu hab ko\'rsatiladi', () => {
    render()
    const hubButton = row('Block').querySelectorAll('td')[1].querySelector('button')!
    act(() => hubButton.click())
    expect(headers()).not.toContain('Best hub')
    const active = [...host.querySelectorAll('button[aria-pressed="true"]')].map((b) => b.textContent)
    expect(active).toContain('Korda')
    expect(active).not.toContain('All hubs')
    expect(row('Block').textContent).toContain(p(20))
  })

  it('bitta hab tanlansa — eski ko\'rinish, hab ustunisiz', () => {
    render('/profit?base=mareks')
    expect(headers()).not.toContain('Best hub')
    expect(row('Block').textContent).toContain(p(5))
    expect(row('Block').textContent).toContain(p(9))
    expect(text()).toContain('latest snapshot of the selected hub')
  })

  it('o\'yinda hali chiqmagan item belgilanadi', () => {
    render()
    const osmotic = row('Electro Osmotic')
    expect(osmotic.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('Not in game yet')
    expect(row('Block').querySelector('[role="img"]')).toBeNull()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import ProfitPage from './ProfitPage'
import { formatPrice, formatSigned } from '../utils/market'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 }, layoutWidth: 'CENTERED' }),
}))

const price = (code: string, ask: number | null, bid: number | null, prevAsk: number | null = null) => ({
  code, itemId: null, bestAsk: ask, bestBid: bid, askVolumeKg: 100, bidVolumeKg: 40, prevAsk, prevBid: null,
})

// Марекс — yangi narxlar; Korda — 10 soat oldingi (eskirgan), lekin blok u yerda qimmat
const BOOKS: Record<string, ReturnType<typeof price>[]> = {
  mareks: [price('Alumite', 2.5, 2), price('Block', 9, 7, 10)],
  korda: [price('Alumite', 3, 2.5), price('Block', 20, 15)],
}
const NOW = new Date().toISOString()
const OLD = new Date(Date.now() - 10 * 3600_000).toISOString()
const HUBS = [
  { id: 'mareks', name: 'Mareks', capturedAt: NOW, lastCapturedAt: NOW },
  { id: 'korda', name: 'Korda', capturedAt: OLD, lastCapturedAt: OLD },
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
    expect(text()).toContain('Fresh data (under 6h): 1 of 2 hubs')
    expect(text()).toContain('last update')
    // Hab yonida narxlar yoshi
    expect(hubCell.querySelector('[data-testid="hub-age"]')!.textContent).toBe('10h')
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
    expect(active.some((a) => a?.startsWith('Korda'))).toBe(true)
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

  it("hab tugmalarida narxlar yoshi: eskirgani sariq va izohli", () => {
    render()
    const chip = (name: string) =>
      [...host.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent?.startsWith(name))!
    expect(chip('Mareks').textContent).toBe('Mareksjust now')
    expect(chip('Korda').textContent).toBe('Korda10h')
    expect(chip('Korda').querySelector('.text-amber-400')).not.toBeNull()
    expect(chip('Korda').getAttribute('title')).toContain('older than 6h')
  })

  it("«Только свежие»: eskirgan hab hisobga olinmaydi; sutkalik o'zgarish va hajm ustunlari", () => {
    render('/profit?fresh=1')
    const block = row('Block')
    const hubCell = block.querySelectorAll('td')[1]
    expect(hubCell.textContent).toContain('Mareks')
    expect(hubCell.textContent).not.toContain('+1')
    // Марекс: 10 → 9 (−10%), sotuvda 100 kg
    expect(headers()).toEqual(expect.arrayContaining(['24h', 'For sale']))
    expect(block.textContent).toContain('-10%')
    expect(block.textContent).toContain('100 kg')
  })

  it("hech bir hab yangi bo'lmasa — tushuntirish", () => {
    const saved = HUBS[0].capturedAt
    HUBS[0].capturedAt = OLD
    try {
      render('/profit?fresh=1')
      expect(text()).toContain('No hubs with fresh prices (under 6h)')
    } finally {
      HUBS[0].capturedAt = saved
    }
  })

  it("«Без сомнительных»: sotish va xarid narxi juda farq qiladigan qator yashiriladi", () => {
    const saved = BOOKS.korda
    BOOKS.korda = [price('Alumite', 3, 2.5), price('Block', 20, 1)] // 20 / 1 = ×20
    try {
      render()
      expect(row('Block')).toBeDefined()
      expect(text()).not.toContain('doubtful hidden')
      // MemoryRouter manzilni faqat mount paytida oladi — yangi root bilan
      act(() => root.unmount())
      root = createRoot(host)
      render('/profit?sure=1')
      // Kordadagi narx shubhali — eng foydali qator yashirildi
      expect(row('Block')).toBeUndefined()
      // Sanoqlar butun ro'yxat bo'yicha qoladi, nechtasi yashirilgani alohida aytiladi
      expect(text()).toContain('doubtful hidden: 1')
    } finally {
      BOOKS.korda = saved
    }
  })

  it('o\'yinda hali chiqmagan item belgilanadi', () => {
    render()
    const osmotic = row('Electro Osmotic')
    expect(osmotic.querySelector('[role="img"]')!.getAttribute('aria-label')).toBe('Not in game yet')
    expect(row('Block').querySelector('[role="img"]')).toBeNull()
  })
})

describe('ProfitPage — turli hablardan', () => {
  it('ingredient arzon habdan, mahsulot qimmat habda; bitta hab bilan solishtiriladi', () => {
    render('/profit?cross=1')
    expect(headers()).toContain('Sell at')
    const chip = [...host.querySelectorAll('button[aria-pressed]')].find((b) => b.textContent === 'Across hubs')!
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    // Alumite Марекс'da 2,5 → blok tannarxi 5; Kordada 20 ga sotiladi → +15 (bitta habda eng yaxshisi +14)
    const block = row('Block')
    const hubCell = block.querySelectorAll('td')[1]
    expect(hubCell.textContent).toContain('Korda')
    const mark = hubCell.querySelector('[data-testid="cross-hubs"]')!
    expect(mark.textContent).toBe('2')
    expect(mark.getAttribute('title')).toBe('Ingredients: Mareks · sell: Korda')
    expect(block.textContent).toContain(p(5))
    expect(block.textContent).toContain(formatSigned(15, 'en-US'))
    expect(text()).toContain('better than one hub: 1')
    expect(text()).toContain('Transport between hubs, its time and risk are not counted')

    act(() => block.querySelector('button')!.click())
    const breakdown = row('Block').nextElementSibling!
    expect(breakdown.querySelector('[data-testid="ingredient-hub"]')!.textContent).toContain('Mareks')
    expect(breakdown.querySelector('[data-testid="cross-single"]')!.textContent)
      .toBe(`Buying and selling everything at one hub: ${formatSigned(14, 'en-US')} (Korda)`)
    expect(breakdown.querySelector('a[href^="/market"]')!.getAttribute('href')).toContain('base=korda')
  })

  it("bitta hab qolsa (faqat yangilar) — belgi va solishtirish chiqmaydi", () => {
    render('/profit?cross=1&fresh=1')
    const block = row('Block')
    expect(block.querySelectorAll('td')[1].textContent).toContain('Mareks')
    expect(block.querySelector('[data-testid="cross-hubs"]')).toBeNull()
    expect(text()).toContain('better than one hub: 0')
    act(() => block.querySelector('button')!.click())
    expect(host.querySelector('[data-testid="cross-single"]')).toBeNull()
  })

  it('bitta hab tanlansa — rejim tugmasi yo\'q va hisob odatdagidek', () => {
    render('/profit?base=mareks&cross=1')
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Across hubs')).toBe(false)
    expect(headers()).not.toContain('Sell at')
    expect(row('Block').textContent).toContain(p(9))
  })
})

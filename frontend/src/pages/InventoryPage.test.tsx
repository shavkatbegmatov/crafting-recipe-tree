import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import InventoryPage from './InventoryPage'
import { formatPrice, formatSigned } from '../utils/market'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 }, layoutWidth: 'CENTERED' }),
}))
vi.mock('../hooks/useItems', () => ({ useCategories: () => ({ data: [] }) }))
vi.mock('../hooks/useCraft', () => ({ useCraftHistory: () => ({ data: undefined }) }))
vi.mock('../hooks/useGameStorage', () => ({ useGameStorage: () => ({ data: [], refetch: vi.fn() }) }))
vi.mock('../hooks/useInventory', () => ({
  useInventory: () => ({ data: [{ itemId: 1, quantity: 1000 }, { itemId: 2, quantity: 1000 }], refetch: vi.fn() }),
  useSaveInventory: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false }),
}))
vi.mock('../components/items/MaterialPicker', () => ({ default: () => null }))

const result = (id: number, name: string, max: number) => ({
  resultItemId: id, resultItemName: name, resultItemNameUz: name, resultItemNameEn: name, resultItemNameUzCyr: name,
  categoryCode: 'MODULE', imageUrl: null, inGame: true, maxCraftable: max, fullyCraftable: true,
  completeness: 1, totalIngredients: 1, missingCount: 0, missing: [],
})

const step = (itemId: number, name: string, quantity: number) =>
  ({ itemId, name, nameUz: name, nameEn: name, nameUzCyr: name, quantity, pieces: true })

// Backend tartibi: Blok, Yoqilg'i, Kabel (Kabelni hech kim sotib olmaydi); keyin oraliq orqali
// yasaladigan Hyper Cap va yetmaydigan Laser
vi.mock('../hooks/useCraftable', () => ({
  useCraftable: () => ({
    data: [
      result(10, 'Block', 5), result(11, 'Fuel', 4), result(12, 'Cable', 3),
      {
        ...result(13, 'Hyper Cap', 0), fullyCraftable: false, completeness: 0, missingCount: 1,
        missing: [{ itemId: 20, name: 'Electronics', nameUz: 'Electronics', nameEn: 'Electronics', nameUzCyr: 'Electronics', required: 10, have: 0 }],
        chainCraftable: 6, intermediates: [step(20, 'Electronics', 10)],
      },
      {
        ...result(14, 'Laser', 0), fullyCraftable: false, completeness: 0.5, missingCount: 1,
        missing: [{ itemId: 21, name: 'Diamond', nameUz: 'Diamond', nameEn: 'Diamond', nameUzCyr: 'Diamond', required: 5, have: 0 }],
        chainCraftable: 0, intermediates: [], rawShortfall: [step(21, 'Diamond', 5)],
      },
      // Radar: retseptda Impactor yetmaydi, aslida esa 2 kg Coltan
      {
        ...result(15, 'Radar', 0), fullyCraftable: false, completeness: 0.5, missingCount: 2,
        missing: [{ itemId: 30, name: 'Impactor', nameUz: 'Impactor', nameEn: 'Impactor', nameUzCyr: 'Impactor', required: 1, have: 0 }],
        chainCraftable: 0, intermediates: [], rawShortfall: [{ ...step(22, 'Coltan', 2), pieces: false }],
      },
      {
        ...result(16, 'Pack', 0), fullyCraftable: false, completeness: 0.5, missingCount: 1,
        missing: [], chainCraftable: 0, intermediates: [], rawShortfall: [step(23, 'Wolframite', 1)],
      },
    ],
    isLoading: false,
    isError: false,
  }),
}))

// Blok: 1 donaga 10 kg alumit; Yoqilg'i: 1 donaga 2 kg kvars; Kabel: 1 kg alumit
vi.mock('../hooks/useRecipeBook', () => ({
  useRecipeBook: () => ({
    data: [
      { itemId: 10, craftTimeSeconds: 10, ingredients: [{ itemId: 1, quantity: 10 }] },
      { itemId: 11, craftTimeSeconds: 10, ingredients: [{ itemId: 2, quantity: 2 }] },
      { itemId: 12, craftTimeSeconds: 10, ingredients: [{ itemId: 1, quantity: 1 }] },
    ],
  }),
}))

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
const book = (itemId: number, bids: ReturnType<typeof order>[], pieces = false, asks: ReturnType<typeof order>[] = []) =>
  ({ code: `I${itemId}`, itemId, asks, bids, pieces })
const hubs = { value: [] as { id: string; name: string; capturedAt: string; items: ReturnType<typeof book>[] }[] }
vi.mock('../hooks/useMarket', () => ({
  useMarketHubs: (enabled: boolean) => ({ hubs: enabled ? hubs.value : [], loading: false, someFailed: false }),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  // Марекс (yangi): blokning 2 tasini 120 dan oladi, alumit 10 dan, olmos 200 dan sotiladi;
  // Диа (eski): yoqilg'i 15 dan, kvars 10 dan oladi, olmos 190 dan (atigi 3 ta), coltan 50 dan sotiladi
  hubs.value = [
    {
      id: 'mareks', name: 'Mareks', capturedAt: new Date().toISOString(),
      items: [
        book(10, [order(120, 2)], true), book(1, [order(10, 1000)]), book(12, []),
        book(21, [], true, [order(200, 10)]),
      ],
    },
    {
      id: 'dia', name: 'Dia', capturedAt: new Date(Date.now() - 10 * 3600_000).toISOString(),
      items: [
        book(11, [order(15, 100)], true), book(2, [order(10, 1000)]),
        book(21, [], true, [order(190, 3)]), book(22, [], false, [order(50, 10)]),
      ],
    },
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
        <InventoryPage />
      </MemoryRouter>,
    )
  })

// To'liq yasaladigan kartalar — yashil nishonli
const cards = () => [...host.querySelectorAll('.panel')].filter((c) => c.querySelector('span[class*="bg-green-500"]'))
const nameOf = (card: Element) => card.querySelector('.flex-1')?.textContent
const cardOf = (name: string) => cards().find((c) => nameOf(c) === name)!.textContent!.replace(/\s+/g, ' ')
const order_ = () => cards().map(nameOf)
const sectionOf = (title: string) =>
  [...host.querySelectorAll('h3')].find((h) => h.textContent?.includes(title))!.closest('.space-y-2\\.5')!
const p = (v: number) => formatPrice(v, 'en-US')

describe('InventoryPage — yasash yoki xomashyoni sotish', () => {
  it('yasab sotish va xomashyoni sotish tushumi, farqi', () => {
    render()
    // Blok: 2 × 120 = 240; 20 kg alumit = 200 → +40
    const block = cardOf('Block')
    expect(block).toContain(`Craft and sell 2 pcs · Mareks${p(240)} ₣`)
    expect(block).toContain('Buyers take only 2 of 5 pcs')
    expect(block).toContain(`Sell the materials${p(200)} ₣`)
    expect(block).toContain(`Crafting pays more${formatSigned(40, 'en-US')} ₣`)
    // Yoqilg'i: 4 × 15 = 60; 8 kg kvars = 80 → −20
    const fuel = cardOf('Fuel')
    expect(fuel).toContain(`Selling the materials pays more${formatSigned(-20, 'en-US')} ₣`)
    expect(fuel).not.toContain('Buyers take only')
    expect(cardOf('Cable')).toContain('No hub buys this item')
  })

  it('eski narxli hab — soat belgisi', () => {
    render()
    const fuelCard = cards().find((c) => c.textContent?.includes('Fuel'))!
    const stale = fuelCard.querySelector('[role="img"][aria-label^="Prices older than 6 hours"]')
    expect(stale?.getAttribute('aria-label')).toContain('Dia')
    const blockCard = cards().find((c) => c.textContent?.includes('Block'))!
    expect(blockCard.querySelector('[aria-label^="Prices older"]')).toBeNull()
  })

  it('"Foydalisi birinchi" — farq bo\'yicha, hisobsizlar oxirida', () => {
    // Yoqilg'i Diada 100 dan: 4 × 100 − 80 = +320 — blokdan (+40) foydali
    hubs.value[1].items[0] = book(11, [order(100, 100)], true)
    render()
    expect(order_()).toEqual(['Block', 'Fuel', 'Cable'])
    const sort = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Most profitable first'))!
    act(() => sort.click())
    expect(sort.getAttribute('aria-pressed')).toBe('true')
    expect(order_()).toEqual(['Fuel', 'Block', 'Cable'])
  })

  it('bozor ma\'lumoti bo\'lmasa — blok ham, tartiblash tugmasi ham yo\'q', () => {
    hubs.value = []
    render()
    expect(host.textContent).not.toContain('Craft or sell the materials')
    expect(host.textContent).not.toContain('No hub buys')
    expect(host.textContent).not.toContain('Most profitable first')
  })
})

describe('InventoryPage — oraliq itemlar orqali yasash', () => {
  it("alohida bo'limda; \"deyarli\" ro'yxatida faqat oraliqlar orqali ham yetmaydiganlar", () => {
    render()
    const chain = sectionOf('Craftable via intermediates')
    expect(chain.querySelector('h3')!.textContent).toContain('(1)')
    const chainText = chain.textContent!.replace(/\s+/g, ' ')
    expect(chainText).toContain('Hyper Cap')
    expect(chainText).toContain('6 pcs')
    expect(chainText).toContain('Craft first (per 1 pcs):')
    expect(chainText).not.toContain('Laser')

    const almost = sectionOf('Almost')
    expect(almost.textContent).toContain('Laser')
    expect(almost.textContent).not.toContain('Hyper Cap')
    expect(almost.querySelector('h3')!.textContent).toContain('(3)')
  })
})

describe('InventoryPage — yetmaydigan xomashyoni bozordan olish', () => {
  const partialCards = () =>
    [...sectionOf('Almost').querySelectorAll('.panel')].map((c) => ({
      name: c.querySelector('.flex-1')?.textContent,
      text: c.textContent!.replace(/\s+/g, ' '),
      el: c,
    }))

  it('aslida yetmaydigan xomashyo va uning bozordagi narxi', () => {
    render()
    const [laser, radar, pack] = partialCards()
    // Olmos: Diada arzon, lekin atigi 3 ta — to'liq olinadigan Mareks: 5 × 200
    expect(laser.text).toContain('Missing materials (per 1 pcs):')
    expect(laser.text).toContain('Diamond— 5 pcs')
    expect(laser.text).toContain(`Buy on the market(Mareks)≈ ${p(1000)} ₣`)
    // Radar: retseptdagi Impactor emas, aslida yetmaydigan Coltan ko'rsatiladi; 2 kg × 50, Dia eski
    expect(radar.text).toContain('Coltan— 2 kg')
    expect(radar.text).not.toContain('Impactor')
    expect(radar.text).toContain('1 more')
    expect(radar.text).toContain(`Buy on the market(Dia)≈ ${p(100)} ₣`)
    expect(radar.el.querySelector('[aria-label^="Prices older than 6 hours"]')).not.toBeNull()
    expect(pack.text).toContain('No hub sells the missing materials')
  })

  it('"Arzoni birinchi" — narxi bo\'yicha, sotuvda yo\'qlar oxirida', () => {
    render()
    expect(partialCards().map((c) => c.name)).toEqual(['Laser', 'Radar', 'Pack'])
    const sort = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Cheapest first'))!
    act(() => sort.click())
    expect(partialCards().map((c) => c.name)).toEqual(['Radar', 'Laser', 'Pack'])
  })
})

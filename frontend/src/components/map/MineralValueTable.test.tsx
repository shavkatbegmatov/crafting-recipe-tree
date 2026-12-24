import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import MineralValueTable from './MineralValueTable'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, asks: Order[], bids: Order[]) => ({
  code, asks, bids, itemId: null, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null,
  pieces: false, bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null,
  prevAsk: null, prevBid: null,
})

// Coltan: tranzitda 300 dan 100 kg, Mareksda 190 dan 5 000 kg; Water: arzon, lekin ko'p
const HUBS = [
  { id: 'transit', name: 'Transit', capturedAt: new Date().toISOString(), items: [quote('Coltan', [], [order(300, 100)])] },
  {
    id: 'mareks', name: 'Mareks', capturedAt: new Date().toISOString(),
    items: [
      quote('Coltan', [order(220, 5000)], [order(190, 5000)]),
      quote('Water', [order(3, 99999)], [order(2, 99999)]),
      quote('Tantalum', [], [order(600, 50)]),
      quote('Block', [], [order(1, 50)]),
    ],
  },
]

vi.mock('../../hooks/useItems', () => ({
  useItems: () => ({
    data: [
      { id: 192, gameCode: 'Coltan', name: 'Coltan', nameUz: 'Coltan', nameEn: 'Coltan', nameUzCyr: 'Coltan', imageUrl: null },
      { id: 5, gameCode: 'Water', name: 'Water', nameUz: 'Water', nameEn: 'Water', nameUzCyr: 'Water', imageUrl: null },
      { id: 300, gameCode: 'Tantalum', name: 'Tantalum', nameUz: 'Tantalum', nameEn: 'Tantalum', nameUzCyr: 'Tantalum', imageUrl: null },
      { id: 194, gameCode: 'Alumite', name: 'Alumite', nameUz: 'Alumite', nameEn: 'Alumite', nameUzCyr: 'Alumite', imageUrl: null },
      { id: 301, gameCode: 'Block', name: 'Block', nameUz: 'Block', nameEn: 'Block', nameUzCyr: 'Block', imageUrl: null },
    ],
    isLoading: false,
  }),
}))
vi.mock('../../hooks/useRecipeBook', () => ({
  useRecipeBook: () => ({
    data: [
      { itemId: 300, craftTimeSeconds: 30, ingredients: [{ itemId: 192, quantity: 2 }, { itemId: 5, quantity: 1 }] },
      { itemId: 301, craftTimeSeconds: 3, ingredients: [{ itemId: 194, quantity: 1 }, { itemId: 5, quantity: 1 }] },
    ],
    isLoading: false,
  }),
}))
vi.mock('../../hooks/useMarket', () => ({
  useMarketHubs: () => ({ hubs: HUBS, loading: false, someFailed: false }),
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

const render = () =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <MineralValueTable />
      </MemoryRouter>,
    )
  })

const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
const click = (label: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label))!.click())

describe('MineralValueTable', () => {
  it("1 000 kg sotish tushumi bo'yicha: Coltan — ko'p oladigan habda; eng qimmat xaridor alohida", () => {
    render()
    const [first, second] = rows()
    // Mareksda 1 000 kg × 190 = 190 000; tranzitdagi 300 — faqat 100 kg gacha
    expect(first).toMatch(/^Coltan/)
    expect(first).toContain('Himalia')
    expect(first).toContain('rare')
    expect(first).toContain('300.00 ₣Transit· up to 100 kg')
    expect(first).toContain('190,000 ₣Mareks')
    expect(first).toContain('220.00 ₣Mareks')
    // Water: 1 000 × 2 = 2 000
    expect(second).toMatch(/^Water.*2,000 ₣Mareks/)
    expect(host.querySelector('tbody a')?.getAttribute('href')).toBe('/items/192')
  })

  it("qayta ishlash: mineraldan yasaladigan eng foydali item va xom sotishdan farqi; shu ustun bo'yicha tartib", () => {
    render()
    const coltan = rows().find((r) => r.startsWith('Coltan'))!
    // (600 − 1 × 3) / 2 = 298.5 ₣/kg — eng qimmat xaridor 300 dan biroz kam
    expect(coltan).toContain('298.50 ₣/kgTantalum· -0.5%')
    const links = [...host.querySelectorAll('tbody a')].map((a) => a.getAttribute('href'))
    expect(links).toContain('/items/300')

    click('Processing')
    expect(rows()[0]).toMatch(/^Coltan/)
    // Water ham Tantalum'ga ketadi: Coltan bozordan 220 dan → (600 − 2 × 220) / 1 = 160 ₣/kg
    expect(rows()[1]).toMatch(/^Water.*160\.00 ₣\/kgTantalum· \+7,900%/)
    // Alumite → Block: (1 − 3) / 1 — zarar, son o'rniga qisqa belgi
    expect(rows().find((r) => r.startsWith('Alumite'))).toContain('loss-making')
    // Mineral hech bir retseptda yo'q — "—"
    expect(rows().find((r) => r.startsWith('Zircon'))).not.toContain('₣/kg')
  })

  it("100 kg — tranzit foydaliroq; 10 000 kg — xaridorlar yetmasa ogohlantiriladi", () => {
    render()
    click('100 kg')
    expect(rows()[0]).toContain('30,000 ₣Transit')
    click('10,000 kg')
    expect(rows()[0]).toContain('950,000 ₣Mareks')
    expect(rows()[0]).toContain('buyers take only 5,000 kg')
  })

  it("bozorda yo'q minerallar oxirida, narxsiz", () => {
    render()
    const zircon = rows().find((r) => r.startsWith('Zircon'))!
    expect(zircon).toContain('Korda')
    expect(zircon.match(/—/g)).toHaveLength(4)
    expect(rows().indexOf(zircon)).toBeGreaterThan(1)
  })

  it("yo'ldosh ro'yxatida yo'q ruda ham bor — qaysi jinsdan chiqishi bilan", () => {
    render()
    expect(rows().find((r) => r.startsWith('Rhodium'))).toContain('Metallic Rock 4×3')
    expect(rows().find((r) => r.startsWith('Cobaltite'))).toContain('Sulfide Rock 3×2')
  })
})

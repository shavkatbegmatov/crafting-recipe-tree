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
    items: [quote('Coltan', [order(220, 5000)], [order(190, 5000)]), quote('Water', [order(3, 99999)], [order(2, 99999)])],
  },
]

vi.mock('../../hooks/useItems', () => ({
  useItems: () => ({
    data: [{ id: 192, gameCode: 'Coltan', name: 'Coltan', nameUz: 'Coltan', nameEn: 'Coltan', nameUzCyr: 'Coltan', imageUrl: null }],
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
    expect(zircon.match(/—/g)).toHaveLength(3)
    expect(rows().indexOf(zircon)).toBeGreaterThan(1)
  })
})

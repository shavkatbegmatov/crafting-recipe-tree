import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import ItemMarketPanel from './ItemMarketPanel'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const auth = { user: { id: 1 } as { id: number } | null }
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => auth,
}))

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
const item = (code: string, itemId: number, asks: ReturnType<typeof order>[], bids: ReturnType<typeof order>[]) => ({
  code, itemId, asks, bids, pieces: false, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  index: null,
  bestAsk: asks.length ? Math.min(...asks.map((a) => a.price)) : null,
  bestBid: bids.length ? Math.max(...bids.map((b) => b.price)) : null,
  askVolumeKg: asks.reduce((s, a) => s + a.amountKg, 0) || null,
  bidVolumeKg: bids.reduce((s, b) => s + b.amountKg, 0) || null,
  prevAsk: null, prevBid: null,
})

const fresh = () => new Date().toISOString()
const old = () => new Date(Date.now() - 10 * 3600_000).toISOString()

// Carbon Mass (item 7): Mareks — arzon sotuvchilar, tranzit — qimmat NPC xaridorlar, ma'lumoti eski
const HUBS = () => [
  {
    id: 'mareks', name: 'Mareks', capturedAt: fresh(),
    items: [item('CarbonMass', 7, [order(1.76, 7630)], [order(1.74, 100), order(1.5, 50000)])],
  },
  {
    id: '6915aa000012', name: null, capturedAt: old(),
    items: [item('Carbon Mass', 7, [], [order(304.41, 500), order(98.24, 490)])],
  },
]

// Narx shartlari bloki alohida testlanadi (ItemPriceAlerts.test.tsx)
vi.mock('./ItemPriceAlerts', () => ({ default: () => null }))
vi.mock('../../hooks/useMarket', () => ({
  useMarketHubs: (enabled: boolean) => ({ hubs: enabled ? HUBS() : [], loading: false, someFailed: false }),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  auth.user = { id: 1 }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (itemId: number) =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ItemMarketPanel itemId={itemId} />
      </MemoryRouter>,
    )
  })

const text = () => (host.textContent ?? '').replace(/\s+/g, ' ')
const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
const links = () => [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))
const tile = (label: string) =>
  ([...host.querySelectorAll('a')].find((a) => a.textContent?.startsWith(label))?.textContent ?? '').replace(/\s+/g, ' ')

describe('ItemMarketPanel', () => {
  it('har hab narxi, qayerda sotish va sotib olish, savdo yo\'li', () => {
    render(7)
    expect(text()).toContain('Prices by hub')
    expect(rows()).toHaveLength(2)
    expect(rows()[0]).toContain('Mareks')
    // Nomsiz hab id oxiri bilan
    expect(rows()[1]).toContain('#000012')
    expect(rows()[1]).toContain('304.41')

    // Qayerda sotish — tranzit, shu narxda 500 kg; qayerda sotib olish — Mareks
    const sell = tile('Where to sell')
    expect(sell).toContain('304.41 ₣/kg')
    expect(sell).toContain('#000012')
    expect(sell).toContain('500 kg at this price')
    const buy = tile('Where to buy')
    expect(buy).toContain('1.76 ₣/kg')
    expect(buy).toContain('Mareks')
    expect(buy).toContain('7,630 kg at this price')

    // Yo'l: 990 kg, foyda buyurtmalar hajmi bo'yicha; havola shu yo'l va itemga
    const profit = 500 * (304.41 - 1.76) + 490 * (98.24 - 1.76)
    expect(text()).toContain(new Intl.NumberFormat('en-US', { maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(profit))
    expect(links()).toContain('/trade?from=mareks&to=6915aa000012&q=CarbonMass')
    expect(links()).toContain('/market?base=mareks&item=CarbonMass')
    expect(links()).toContain('/market?base=6915aa000012&item=Carbon%20Mass')
  })

  it('eski narxlar ogohlantiriladi', () => {
    render(7)
    expect(text()).toContain('Prices older than 6 hours')
    expect(host.querySelectorAll('td.text-amber-400')).toHaveLength(1)
  })

  it('item hech bir habda yo\'q yoki tizimga kirilmagan — panel chiqmaydi', () => {
    render(404)
    expect(host.innerHTML).toBe('')
    auth.user = null
    render(7)
    expect(host.innerHTML).toBe('')
  })
})

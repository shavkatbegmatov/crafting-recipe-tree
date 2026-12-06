import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import TradePage from './TradePage'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1 }, layoutWidth: 'CENTERED' }),
}))

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
const item = (code: string, asks: ReturnType<typeof order>[], bids: ReturnType<typeof order>[]) => ({
  code, asks, bids, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  index: null, bestAsk: null, bestBid: null, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null,
})

// Ikki hab: Mareks — arzon sotuvchilar, tranzit — qimmat NPC xaridorlar (2026-12-06 ga yaqin)
const BOOKS: Record<string, ReturnType<typeof item>[]> = {
  mareks: [item('CarbonMass', [order(1.76, 7630)], [order(1.74, 100), order(1.5, 50000)])],
  transit: [item('CarbonMass', [], [order(304.41, 500), order(98.24, 490)])],
}

vi.mock('../hooks/useMarket', () => ({
  useMarketBases: () => ({
    data: [
      { id: 'mareks', name: 'Mareks', snapshotCount: 1, lastCapturedAt: null },
      { id: 'transit', name: 'Transit', snapshotCount: 1, lastCapturedAt: null },
    ],
    isLoading: false,
    isError: false,
    isSuccess: true,
  }),
  useMarketLatestMany: (ids: string[]) =>
    ids.map((id) => ({
      data: { capturedAt: new Date().toISOString(), items: BOOKS[id] },
      dataUpdatedAt: 1,
      isLoading: false,
      isError: false,
    })),
}))

vi.mock('../hooks/useGameStorage', () => ({
  useGameStorage: () => ({
    data: [{
      baseId: 'mareks',
      baseName: 'Mareks',
      home: true,
      capturedAt: new Date().toISOString(),
      items: [{ code: 'CarbonMass', amountKg: 600, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null }],
    }],
    isLoading: false,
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

const render = (url = '/trade') =>
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[url]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <TradePage />
      </MemoryRouter>,
    )
  })

const text = () => host.textContent ?? ''
const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
const fmt = (v: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: v >= 1000 ? 0 : 2, maximumFractionDigits: v >= 1000 ? 0 : 2, signDisplay: 'exceptZero' }).format(v)
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!

describe('TradePage', () => {
  it('hablar orasida: Mareks → Transit, miqdor va foyda order kitobi bo\'yicha', () => {
    render()
    // 500 kg 304,41 ga, 490 kg 98,24 ga — hammasi 1,76 dan olinadi
    const profit = 500 * (304.41 - 1.76) + 490 * (98.24 - 1.76)
    const [row] = rows()
    expect(row).toContain('Carbon Mass')
    expect(row).toContain('Mareks')
    expect(row).toContain('Transit')
    expect(row).toContain('990')
    expect(row).toContain(fmt(profit))
    expect(text()).toContain('Profitable routes: 1')
  })

  it('qayerdan filtri: tranzitdan yo\'l yo\'q', () => {
    render('/trade?from=transit')
    expect(rows()).toEqual(['No profitable routes found'])
  })

  it('omborimdagilar: tranzitda joyida sotishdan qancha ortiq', () => {
    render()
    act(() => button('My storage').click())
    const local = 100 * 1.74 + 500 * 1.5
    const revenue = 500 * 304.41 + 100 * 98.24
    const [row] = rows()
    expect(row).toContain('Transit')
    expect(row).toContain(fmt(revenue - local))
    expect(text()).toContain('pricier elsewhere: 1')
    // Qator ochilsa — har hab bo'yicha variantlar
    act(() => host.querySelector<HTMLButtonElement>('tbody button[aria-expanded]')!.click())
    expect(text()).toContain('Mareks · here')
    expect(text()).toContain(`${fmt(revenue)}`.replace('+', ''))
  })
})

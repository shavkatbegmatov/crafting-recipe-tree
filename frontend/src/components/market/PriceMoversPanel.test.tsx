import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import PriceMoversPanel from './PriceMoversPanel'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const quote = (code: string, bid: [number | null, number | null], ask: [number | null, number | null], pieces = false) => ({
  code, asks: [], bids: [], itemId: null, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null,
  pieces, bestBid: bid[0], prevBid: bid[1], bestAsk: ask[0], prevAsk: ask[1], askVolumeKg: null, bidVolumeKg: null,
})

const state = vi.hoisted(() => ({ hubs: [] as unknown[] }))
vi.mock('../../hooks/useMarket', () => ({ useMarketHubs: () => ({ hubs: state.hubs, loading: false, someFailed: false }) }))

const fresh = new Date().toISOString()
const HUBS = [
  {
    id: 'himalia', name: 'Himalia transit', capturedAt: fresh,
    items: [
      quote('Alumite', [57.17, 19.74], [60, 60]),
      // Sotuvchi 8.8 → 10 000: bema'ni foiz o'rniga "×N"
      quote('RoadSector', [3, 3], [10000, 8.8]),
    ],
  },
  {
    id: 'korda', name: 'Korda base', capturedAt: '2026-12-01T00:00:00Z',
    items: [quote('Coltan', [80.04, 189.18], [90, 100]), quote('Block', [null, null], [5, 5], true)],
  },
  // Har biri 2% ga o'sgan 15 ta item — "hammasi" tugmasi uchun
  { id: 'dia', name: 'Dia', capturedAt: fresh, items: Array.from({ length: 15 }, (_, i) => quote(`Item${i}`, [102, 100], [null, null])) },
]

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.hubs = HUBS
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
        <PriceMoversPanel />
      </MemoryRouter>,
    )
  })

const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
const click = (label: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label))!.click())

describe('PriceMoversPanel', () => {
  it("eng katta o'zgarishlar birinchi; narx, foiz va savdo ishorasi; qator item grafigiga olib boradi", () => {
    render()
    const r = rows()
    expect(r).toHaveLength(15)
    expect(r[0]).toBe('Road SectorHimalia transitSell8.8010,000 ₣/kg×1,136')
    expect(r[1]).toBe('AlumiteHimalia transitBuy19.7457.17 ₣/kg+189.6%sell')
    expect(r[2]).toBe('ColtanKorda baseBuy189.1880.04 ₣/kg-57.7%')
    expect(r[3]).toBe('ColtanKorda baseSell100.0090.00 ₣/kg-10%buy')
    expect(host.querySelector('tbody a')?.getAttribute('href')).toBe('/market?base=himalia&item=RoadSector')

    click('Show all')
    expect(rows()).toHaveLength(19)
  })

  it("yo'nalish va tomon bo'yicha filtr", () => {
    render()
    click('Falling')
    expect(rows().map((r) => r.slice(0, 6))).toEqual(['Coltan', 'Coltan'])
    click('Sell')
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toContain('buy')
    click('Rising')
    expect(rows().map((r) => r.slice(0, 11))).toEqual(['Road Sector'])
  })

  it("o'zgarish bo'lmasa — xabar", () => {
    state.hubs = [{ id: 'h', name: 'H', capturedAt: fresh, items: [quote('Water', [10, 10], [12, 12])] }]
    render()
    expect(host.textContent).toContain('No notable price changes')
    expect(host.querySelector('table')).toBeNull()
  })
})

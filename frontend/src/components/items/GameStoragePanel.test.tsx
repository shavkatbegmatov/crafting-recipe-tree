import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import type { GameStorage } from '../../api/gameStorage'
import GameStoragePanel from './GameStoragePanel'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// Market hook'lari tarmoqqa chiqmasin: ikki hab, Марекс narxlari
const latestCalls: (string | null)[] = []
vi.mock('../../hooks/useMarket', () => ({
  useMarketBases: () => ({ data: [{ id: 'dia', name: 'Dia' }, { id: 'mareks', name: 'Mareks' }] }),
  useMarketLatest: (base: string | null) => {
    latestCalls.push(base)
    return {
      data: {
        items: [
          { code: 'WasteRock', bestAsk: 0.88, bestBid: 0.78, askVolumeKg: 1, bidVolumeKg: 1, bids: [{ price: 0.78, amountKg: 100000 }] },
          // Xaridorlar 1000 donagina oladi
          { code: 'RoadSector', bestAsk: 10000, bestBid: 3.03, askVolumeKg: 1, bidVolumeKg: 1, bids: [{ price: 3.03, amountKg: 1000 }] },
          { code: 'Hull', bestAsk: 500, bestBid: null, askVolumeKg: 1, bidVolumeKg: null, bids: [] },
        ],
      },
    }
  },
}))

const storage = (baseId: string, home: boolean, items: [string, number, boolean][]): GameStorage => ({
  baseId,
  baseName: baseId.toUpperCase(),
  home,
  capturedAt: '2026-12-06T08:00:00Z',
  items: items.map(([code, amountKg, pieces]) => ({
    code, amountKg, pieces, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  })),
})

const STORAGES = [
  storage('mareks', true, [['WasteRock', 1000, false], ['RoadSector', 10, true], ['Hull', 2, true]]),
  storage('far', false, [['WasteRock', 500, false]]),
]

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  localStorage.clear()
  latestCalls.length = 0
  await i18n.changeLanguage('en')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (storages = STORAGES) =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <GameStoragePanel storages={storages} onReloadInventory={() => {}} reloading={false} />
      </MemoryRouter>,
    )
  })

const text = () => host.textContent ?? ''
const fmt = (v: number) => new Intl.NumberFormat('en-US', { minimumFractionDigits: v >= 1000 ? 0 : 2, maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v)

describe('GameStoragePanel — bozor qiymati', () => {
  it('sukut: uy bazasi habi, darhol sotish (bid); narxsizlar alohida', () => {
    render()
    expect(latestCalls.at(-1)).toBe('mareks')
    const total = 1500 * 0.78 + 10 * 3.03
    expect(text()).toContain(`${fmt(total)} ₣`)
    expect(text()).toContain('no price: 1') // Hull — bid yo'q
    // Uy bazasi ochiq: item qiymati ko'rinadi
    expect(text()).toContain(`${fmt(1000 * 0.78)} ₣`)
  })

  it('buyurtma bilan (ask) — tanlov eslab qolinadi', () => {
    render()
    const ask = [...host.querySelectorAll('button')].find((b) => b.textContent === 'By order')!
    act(() => ask.click())
    const total = 1500 * 0.88 + 10 * 10000 + 2 * 500
    expect(text()).toContain(`${fmt(total)} ₣`)
    expect(text()).not.toContain('no price')
    expect(localStorage.getItem('storageValue.side')).toBe('ask')
  })

  it('hab tanlansa — o\'sha habning narxlari so\'raladi va eslab qolinadi', () => {
    render()
    const select = host.querySelector('select')!
    act(() => {
      select.value = 'dia'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(latestCalls.at(-1)).toBe('dia')
    expect(localStorage.getItem('storageValue.hub')).toBe('dia')
  })

  it('darhol sotish: xaridorlar olmaydigan qoldiq qiymatga kirmaydi', () => {
    render([storage('mareks', true, [['RoadSector', 1500, true]])])
    expect(text()).toContain(`${fmt(1000 * 3.03)} ₣`)
    expect(text()).toContain('partly sellable: 1')
    const cell = [...host.querySelectorAll('span[title]')].find((s) => s.getAttribute('title')?.includes('Buyers take only'))
    expect(cell?.getAttribute('title')).toContain('Buyers take only 1,000 of 1,500 pcs')
  })
})

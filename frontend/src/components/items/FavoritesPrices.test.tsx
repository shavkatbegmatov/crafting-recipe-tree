import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import type { CraftItem } from '../../api/types'
import i18n from '../../i18n'
import FavoritesPrices from './FavoritesPrices'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, itemId: number, asks: Order[], bids: Order[], prev: { ask?: number; bid?: number } = {}) => ({
  code, asks, bids, itemId, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null, pieces: false,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null,
  prevAsk: prev.ask ?? null, prevBid: prev.bid ?? null,
})

const state = vi.hoisted(() => ({ hubs: [] as unknown[] }))
vi.mock('../../hooks/useMarket', () => ({ useMarketHubs: () => ({ hubs: state.hubs, loading: false, someFailed: false }) }))

const fresh = new Date().toISOString()
// Coltan: Mareksda arzon sotiladi (150), tranzitda qimmat olinadi (220) — hablar orasida foyda
const HUBS = [
  {
    id: 'mareks', name: 'Mareks', capturedAt: fresh,
    items: [quote('Coltan', 1, [order(150, 40)], [order(140, 500)], { ask: 160, bid: 140 }), quote('Water', 2, [order(3, 999)], [])],
  },
  {
    id: 'transit', name: 'Transit', capturedAt: '2026-12-01T00:00:00Z',
    items: [quote('Coltan', 1, [], [order(220, 10)], { bid: 200 })],
  },
]
const item = (id: number, name: string) => ({ id, name, nameUz: name, nameEn: name, nameUzCyr: name, imageUrl: null }) as CraftItem
const ITEMS = [item(1, 'Coltan'), item(2, 'Water'), item(3, 'Hull')]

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

const render = (items: CraftItem[]) =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <FavoritesPrices items={items} />
      </MemoryRouter>,
    )
  })

const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())

describe('FavoritesPrices', () => {
  it("har sevimli item: eng yaxshi sotish va sotib olish narxi, sutkalik o'zgarish, hablar orasidagi yo'l", () => {
    render(ITEMS)
    const [coltan, water] = rows()
    // Sotish: tranzitda 220 (200 dan +10%), 10 kg gacha; sotib olish: Mareksda 150 (160 dan −6.3%)
    expect(coltan).toBe('Coltan+10%220.00 ₣Transit· up to 10 kg-6.3%150.00 ₣Mareks· up to 40 kg+700.00 ₣MareksTransit· 10 kg')
    expect(water).toBe('Water—3.00 ₣Mareks· up to 999 kg—')
    expect([...host.querySelectorAll('tbody a')].map((a) => a.getAttribute('href'))).toEqual([
      '/items/1', '/trade?from=mareks&to=transit&q=Coltan', '/items/2',
    ])
    // Hull hech bir habda yo'q — jadvalda emas, pastda soni
    expect(host.textContent).toContain('Not on any hub: 1.')
  })

  it("birorta sevimli ham bozorda bo'lmasa — panel yo'q", () => {
    render([item(3, 'Hull')])
    expect(host.textContent).toBe('')
  })
})

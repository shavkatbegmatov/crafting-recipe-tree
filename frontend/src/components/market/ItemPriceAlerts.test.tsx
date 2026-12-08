import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import ItemPriceAlerts from './ItemPriceAlerts'
import type { HubQuote } from '../../utils/itemMarket'
import type { HubBook } from '../../utils/trade'
import type { PriceAlert } from '../../api/priceAlerts'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  alerts: [] as unknown[],
  create: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('./TelegramConnect', () => ({ default: () => null }))
vi.mock('../../hooks/usePriceAlerts', () => ({
  usePriceAlerts: () => ({ data: state.alerts }),
  useCreatePriceAlert: () => ({ mutate: state.create, reset: vi.fn(), isPending: false, isError: false, error: null }),
  useDeletePriceAlert: () => ({ mutate: state.remove, isPending: false, variables: undefined }),
}))

const price = (code: string, bestAsk: number | null, bestBid: number | null) => ({
  code, bestAsk, bestBid, itemId: 1, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null,
  index: null, pieces: false, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null, asks: [], bids: [],
})

const HUBS: HubBook[] = [
  { id: 'mareks', name: 'Mareks', capturedAt: null, items: [price('Carbon Mass', 2.5, 2.02)] },
  { id: 'transit', name: 'Transit', capturedAt: null, items: [price('CarbonMass', 3.1, 304.41)] },
]
const QUOTES: HubQuote[] = HUBS.map((h) => ({ hubId: h.id, hubName: h.name, capturedAt: null, price: h.items[0] }))

const alert = (over: Partial<PriceAlert>): PriceAlert => ({
  id: 1, itemCode: 'CarbonMass', side: 'bid', direction: 'above', threshold: 300, baseId: null,
  triggered: false, lastTriggeredAt: null, lastPrice: null, createdAt: '2026-12-07T00:00:00Z', ...over,
})

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.alerts = []
  state.create.mockReset()
  state.remove.mockReset()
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
    root.render(<ItemPriceAlerts code="Carbon Mass" quotes={QUOTES} hubs={HUBS} priceUnit="₣/kg" locale="en" />)
  })

const button = (text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement

function setValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
}

describe('ItemPriceAlerts', () => {
  it("shu itemning shartlari (kod yozilishi farq qilsa ham): shart, hab, joriy narx va holat; boshqa item ko'rinmaydi", () => {
    state.alerts = [
      alert({ id: 1 }),
      alert({ id: 2, side: 'ask', direction: 'below', threshold: 2, baseId: 'mareks', triggered: true, lastPrice: 1.9, lastTriggeredAt: new Date().toISOString() }),
      alert({ id: 3, itemCode: 'Water' }),
    ]
    render()
    const items = [...host.querySelectorAll('li')].map((li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim())
    expect(items).toEqual([
      // flex elementlar orasidagi bo'shliq CSS gap bilan — textContent'da ular yopishib turadi
      'Buy ≥ 300.00 ₣/kg· any hub· now 304.41waiting',
      'Sell ≤ 2.00 ₣/kg· Mareks· now 2.50fired',
    ])

    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Delete alert"]')!.click())
    expect(state.remove).toHaveBeenCalledWith(1)
  })

  it("forma: chegara joriy eng yaxshi narx bilan to'ladi, tomon o'zgarsa yo'nalish ham; yuborilganda shart yaratiladi", () => {
    render()
    expect(host.textContent).toContain('Get notified when the price reaches your level.')
    act(() => button('Alert me').click())

    const [side, direction, hub] = [...host.querySelectorAll('select')]
    const input = host.querySelector('input')!
    expect(input.value).toBe('304.41') // eng qimmat xaridor
    expect(direction.value).toBe('above')

    act(() => setValue(side, 'ask'))
    expect(input.value).toBe('2.5') // eng arzon sotuvchi
    expect(direction.value).toBe('below')

    act(() => setValue(input, '2,2'))
    act(() => setValue(hub, 'transit'))
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    expect(state.create).toHaveBeenCalledWith(
      { itemCode: 'Carbon Mass', side: 'ask', direction: 'below', threshold: 2.2, baseId: 'transit' },
      expect.anything(),
    )
  })

  it("noto'g'ri narx yuborilmaydi va xato ko'rsatiladi", () => {
    render()
    act(() => button('Alert me').click())
    act(() => setValue(host.querySelector('input')!, '0'))
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))

    expect(state.create).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Enter a price above zero')
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import OrderWatch from './OrderWatch'
import type { MarketItemPrice, MarketOrder } from '../../api/market'
import type { OrderWatch as Settings } from '../../api/orderWatch'
import type { HubBook } from '../../utils/trade'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  watch: { enabled: false, nick: null, alerts: false } as unknown,
  save: vi.fn(),
  remove: vi.fn(),
  toastOk: vi.fn(),
}))

vi.mock('../../api/orderWatch', async (orig) => ({
  ...(await orig<typeof import('../../api/orderWatch')>()),
  fetchOrderWatch: () => Promise.resolve(state.watch),
  saveOrderWatch: (nick: string, alerts: boolean) => state.save(nick, alerts),
  deleteOrderWatch: () => state.remove(),
}))
vi.mock('../market/TelegramConnect', () => ({ default: () => <span data-testid="tg" /> }))
vi.mock('../../utils/toast', () => ({ toast: { success: state.toastOk, error: vi.fn(), info: vi.fn() } }))

const o = (price: number, amountKg: number, owner: string): MarketOrder => ({ price, amountKg, owner, npc: false })
const priced = (code: string, asks: MarketOrder[], bids: MarketOrder[] = []) =>
  ({ code, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null, asks, bids, pieces: false } as unknown as MarketItemPrice)
const HUBS: HubBook[] = [
  {
    id: 'dia', name: 'Dia', capturedAt: new Date().toISOString(),
    items: [
      priced('Alumite', [o(1.95, 100, 'Rival'), o(2, 300, 'Pilot')]),
      priced('Water', [], [o(5, 1000, 'Pilot'), o(4.5, 10, 'Rival')]),
    ],
  },
]

let root: Root
let host: HTMLDivElement
let qc: QueryClient

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.watch = { enabled: false, nick: null, alerts: false }
  state.save.mockReset().mockImplementation((nick: string, alerts: boolean) =>
    Promise.resolve({ enabled: true, nick, alerts } as Settings))
  state.remove.mockReset().mockResolvedValue(undefined)
  state.toastOk.mockReset()
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

async function render() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <OrderWatch hubs={HUBS} nameOf={(m) => m.code} matches={() => true} locale="en" />
        </MemoryRouter>
      </QueryClientProvider>,
    )
  })
  await settle()
}

const byTest = (id: string) => host.querySelector(`[data-testid="${id}"]`)
const nickInput = () => host.querySelector('input:not([type])') as HTMLInputElement
const checkbox = () => host.querySelector('input[type="checkbox"]') as HTMLInputElement
const button = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label)
const type = (value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(nickInput(), value)
    nickInput().dispatchEvent(new Event('input', { bubbles: true }))
  })
const click = async (el: HTMLElement) => {
  await act(async () => { el.click() })
  await settle()
}
const statuses = () => [...host.querySelectorAll('[data-testid="my-order-status"]')].map((e) => e.textContent)

describe('OrderWatch', () => {
  it("nik kiritilmagan: yozilgan nik bo'yicha orderlar darhol ko'rinadi; saqlanadi", async () => {
    await render()
    expect(byTest('order-watch-status')?.textContent).toBe('No nick set')
    expect(byTest('my-order-row')).toBeNull()
    act(() => {
      nickInput().focus()
    })
    expect([...host.querySelectorAll('[role="option"]')].map((e) => e.textContent)).toEqual(['Pilot', 'Rival'])

    type('nobody')
    expect(byTest('order-watch-empty')?.textContent).toContain('nobody')

    type('pilot')
    expect(byTest('order-watch-summary')?.textContent).toBe('Orders: 2 · beaten: 1')
    expect(statuses()).toEqual(['Beaten by 2.5%', 'Best'])

    await click(button('Save')!)
    expect(state.save).toHaveBeenCalledWith('pilot', true)
    expect(state.toastOk).toHaveBeenCalledWith('Nick saved')
    expect(byTest('order-watch-status')?.textContent).toBe('Notifications on')
    expect(byTest('tg')).not.toBeNull()
    expect(button('Save')!.disabled).toBe(true)
  })

  it("saqlangan: nik maydonda; faqat o'zib ketilganlar; bildirishnomasiz saqlash va o'chirish", async () => {
    state.watch = { enabled: true, nick: 'Pilot', alerts: true }
    await render()
    expect(nickInput().value).toBe('Pilot')
    expect(host.querySelectorAll('[data-testid="my-order-row"]')).toHaveLength(2)

    await click(button('Beaten only')!)
    expect(statuses()).toEqual(['Beaten by 2.5%'])

    await click(checkbox())
    expect(button('Save')!.disabled).toBe(false)
    await click(button('Save')!)
    expect(state.save).toHaveBeenCalledWith('Pilot', false)
    expect(byTest('order-watch-status')?.textContent).toBe('No notifications')
    expect(byTest('tg')).toBeNull()

    await click(button('Remove')!)
    expect(state.remove).toHaveBeenCalledTimes(1)
    expect(state.toastOk).toHaveBeenCalledWith('Nick removed')
    expect(byTest('order-watch-status')?.textContent).toBe('No nick set')
    expect(nickInput().value).toBe('')
  })
})

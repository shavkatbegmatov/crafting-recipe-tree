import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import RouteAlertSettings from './RouteAlertSettings'
import type { RouteAlert } from '../../api/routeAlerts'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  alert: { enabled: false, minProfit: null } as unknown,
  save: vi.fn(),
  remove: vi.fn(),
  toastOk: vi.fn(),
}))

vi.mock('../../api/routeAlerts', () => ({
  fetchRouteAlert: () => Promise.resolve(state.alert),
  saveRouteAlert: (min: number) => state.save(min),
  deleteRouteAlert: () => state.remove(),
}))
// Telegram tugmasi alohida sinovdan o'tgan — bu yerda faqat qayerda chiqishi
vi.mock('../market/TelegramConnect', () => ({ default: () => <span data-testid="tg" /> }))
vi.mock('../../utils/toast', () => ({ toast: { success: state.toastOk, error: vi.fn(), info: vi.fn() } }))

let root: Root
let host: HTMLDivElement
let qc: QueryClient

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.alert = { enabled: false, minProfit: null }
  state.save.mockReset().mockImplementation((min: number) => Promise.resolve({ enabled: true, minProfit: min } as RouteAlert))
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
        <RouteAlertSettings locale="en" />
      </QueryClientProvider>,
    )
  })
  await settle()
}

const status = () => host.querySelector('[data-testid="route-alerts-status"]')?.textContent
const input = () => host.querySelector('input') as HTMLInputElement
const button = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label)
const type = (value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), value)
    input().dispatchEvent(new Event('input', { bubbles: true }))
  })
const click = async (label: string) => {
  await act(async () => { button(label)!.click() })
  await settle()
}

describe('RouteAlertSettings', () => {
  it("o'chiq: taklif qilingan chegara bilan yoqiladi, keyin holat va Telegram tugmasi chiqadi", async () => {
    await render()
    expect(status()).toBe('Off')
    expect(input().value).toBe('5000')
    expect(host.querySelector('[data-testid="tg"]')).toBeNull()

    type('2 500')
    await click('Enable')

    expect(state.save).toHaveBeenCalledWith(2500)
    expect(status()).toBe('On: from 2,500 ₣')
    expect(state.toastOk).toHaveBeenCalledWith('Route alerts saved')
    expect(host.querySelector('[data-testid="tg"]')).not.toBeNull()
    // Chegara o'zgarmagan — saqlash tugmasi o'chiq
    expect(button('Save')!.disabled).toBe(true)
  })

  it("yoqilgan: saqlangan chegara maydonda; noto'g'ri qiymat saqlanmaydi; o'chirish", async () => {
    state.alert = { enabled: true, minProfit: 1000 }
    await render()
    expect(status()).toBe('On: from 1,000 ₣')
    expect(input().value).toBe('1000')

    type('abc')
    expect(input().getAttribute('aria-invalid')).toBe('true')
    expect(button('Save')!.disabled).toBe(true)

    await click('Disable')
    expect(state.remove).toHaveBeenCalledTimes(1)
    expect(status()).toBe('Off')
    expect(button('Enable')).toBeDefined()
    expect(state.toastOk).toHaveBeenCalledWith('Route alerts disabled')
  })
})

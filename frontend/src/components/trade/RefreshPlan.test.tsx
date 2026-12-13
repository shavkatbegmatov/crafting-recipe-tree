import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import type { MarketItemPrice } from '../../api/market'
import type { RefreshTarget } from '../../utils/refreshPlan'
import type { TradeRoute } from '../../utils/trade'
import RefreshPlan from './RefreshPlan'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const daysAgo = (d: number) => new Date(Date.now() - d * 86400_000).toISOString()
const best = { code: 'WasteRock', item: { code: 'WasteRock' } as MarketItemPrice, from: 'mareks', to: 'himalia', profit: 391793 } as TradeRoute
const TARGETS: RefreshTarget[] = [
  { id: 'himalia', name: 'Транзит Гималии', capturedAt: daysAgo(7), noMarket: false, routes: 44, atStake: 1369815, best, storageItems: 0, storageValue: 0 },
  { id: 'korda', name: 'Южный транзит Корды', capturedAt: daysAgo(8), noMarket: false, routes: 0, atStake: 0, best: null, storageItems: 2, storageValue: 344350 },
  { id: 'valetudo', name: 'Valetudo Deep', capturedAt: null, noMarket: true, routes: 0, atStake: 0, best: null, storageItems: 12, storageValue: 46204 },
]
const HUBS: Record<string, string> = { mareks: 'Хаб «Марекс»', himalia: 'Транзит Гималии' }

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (targets = TARGETS) =>
  act(() => {
    root.render(
      <MemoryRouter>
        <RefreshPlan targets={targets} hubName={(id) => HUBS[id] ?? id} nameOf={(m) => m.code} locale="ru-RU" />
      </MemoryRouter>,
    )
  })
const rows = () => [...host.querySelectorAll('[data-testid="refresh-target"]')]
  // Bo'laklar orasidagi bo'shliq CSS gap bilan — matnda qo'shamiz
  .map((r) => [...r.children].map((c) => c.textContent).join(' ').replace(/\s+/g, ' ').trim())
const toggle = () => host.querySelector<HTMLButtonElement>('button[aria-expanded]')!

describe('RefreshPlan', () => {
  it("eski hablar: yoshi, yo'llar, eng yaxshisi va ombor; bozor narxi yo'q baza — havolasiz", () => {
    render()
    expect(host.textContent).toContain('Куда слетать за ценами')
    expect(rows()).toEqual([
      '1. Транзит Гималии 7 дней назад маршрутов: 44 · прибыль до +1 369 815 ₣ лучший: WasteRock, Хаб «Марекс» → Транзит Гималии, +391 793 ₣',
      '2. Южный транзит Корды 8 дней назад на складе товаров: 2, ≈344 350 ₣',
      '3. Valetudo Deep цен ещё нет на складе товаров: 12, ≈46 204 ₣',
    ])
    const links = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(links).toEqual(['/market?base=himalia', '/market?base=korda'])
  })

  it("yig'ish va ochish — tanlov saqlanadi; ro'yxat bo'sh bo'lsa panel yo'q", () => {
    render()
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    act(() => toggle().click())
    expect(rows()).toEqual([])
    expect(localStorage.getItem('trade.refreshOpen')).toBe('0')

    act(() => root.unmount())
    root = createRoot(host)
    render()
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    render([])
    expect(host.querySelector('[data-testid="refresh-plan"]')).toBeNull()
  })
})

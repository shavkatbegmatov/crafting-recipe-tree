import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import type { HubBook } from '../../utils/trade'
import CargoPlanner, { parseAmount } from './CargoPlanner'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, asks: Order[], bids: Order[]) => ({
  code, asks, bids, itemId: null, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null, pieces: false,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null,
})
const fresh = new Date().toISOString()
const hub = (id: string, items: ReturnType<typeof quote>[]): HubBook => ({ id, name: id, capturedAt: fresh, items })

// Mareks → Transit: Coltan 150 → 220 (100 kg), Water 2 → 5 (1 000 kg); Mareks → Dia: Water 2 → 4
const HUBS = [
  hub('Mareks', [quote('Coltan', [order(150, 100)], []), quote('Water', [order(2, 1000)], [])]),
  hub('Transit', [quote('Coltan', [], [order(220, 300)]), quote('Water', [], [order(5, 1000)])]),
  hub('Dia', [quote('Water', [], [order(4, 1000)])]),
]

let root: Root
let host: HTMLDivElement
const onPick = vi.fn()

beforeEach(async () => {
  await i18n.changeLanguage('en')
  localStorage.clear()
  onPick.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (from = '', to = '') =>
  act(() => {
    root.render(<CargoPlanner hubs={HUBS} from={from} to={to} nameOf={(m) => m.code} onPick={onPick} locale="en" />)
  })

const rows = () => [...host.querySelectorAll('tbody tr')].map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
const summary = () => (host.querySelector('[data-testid="cargo-summary"]')?.textContent ?? '').replace(/\s+/g, ' ')
const inputs = () => [...host.querySelectorAll('input')] as HTMLInputElement[]
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('parseAmount', () => {
  it("bo'shliq va vergul bilan; bo'sh, nol va manfiy — null", () => {
    expect(parseAmount('10 000')).toBe(10000)
    expect(parseAmount('2,5')).toBe(2.5)
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('0')).toBeNull()
    expect(parseAmount('-5')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
  })
})

describe('CargoPlanner', () => {
  it("sukut bo'yicha 1 000 kg trum: eng foydali yo'nalish, yuk va boshqa yo'nalishlar", () => {
    render()
    expect(summary()).toContain('MareksTransit')
    // Coltan 100 kg × 70 + Water 900 kg × 3
    expect(summary()).toContain('profit +9,700 ₣')
    expect(summary()).toContain('load 1,000 of 1,000 kg')
    expect(summary()).toContain('hold is full')
    expect(rows()).toEqual([
      'Coltan100 kg150.00220.0015,000 ₣+7,000 ₣',
      'Water900 kg2.005.001,800 ₣+2,700 ₣',
    ])
    const other = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Mareks'))!
    expect(other.textContent).toContain('Dia')
    act(() => other.click())
    expect(onPick).toHaveBeenCalledWith('Mareks', 'Dia')
  })

  it("trum va byudjetni o'zgartirish — reja qayta hisoblanadi va eslab qolinadi", () => {
    render()
    const [capacity, budget] = inputs()
    type(capacity, '50')
    expect(rows()).toEqual(['Coltan50 kg150.00220.007,500 ₣+3,500 ₣'])
    type(capacity, '100000')
    type(budget, '1 000')
    // 1 000 ₣ bilan Water 500 kg (+1 500) Coltan 6.67 kg dan (+467) foydaliroq
    expect(rows()).toEqual(['Water500 kg2.005.001,000 ₣+1,500 ₣'])
    expect(summary()).toContain('budget is used up')
    expect(localStorage.getItem('cargo.capacity')).toBe('100000')
    expect(localStorage.getItem('cargo.budget')).toBe('1 000')
  })

  it("noto'g'ri trum — ogohlantirish; foydali yo'nalish yo'q — xabar", () => {
    render()
    type(inputs()[0], '0')
    expect(host.textContent).toContain('Enter the hold capacity')
    expect(inputs()[0].getAttribute('aria-invalid')).toBe('true')

    // Kiritilgan qiymat eslab qolinadi — keyingi render uchun tozalanadi
    act(() => root.unmount())
    localStorage.clear()
    root = createRoot(host)
    render('Transit')
    expect(host.textContent).toContain('No profitable run')
  })
})

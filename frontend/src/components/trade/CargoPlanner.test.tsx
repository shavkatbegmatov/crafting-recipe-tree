import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import type { GameStorage } from '../../api/gameStorage'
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

// Mareks → Transit: Coltan 150 → 220 (100 kg), Water 2 → 5 (1 000 kg); Mareks → Dia: Water 2 → 4;
// qaytishda Transit → Mareks: Salt 3 → 4 (500 kg)
const HUBS = [
  hub('Mareks', [quote('Coltan', [order(150, 100)], []), quote('Water', [order(2, 1000)], []), quote('Salt', [], [order(4, 500)])]),
  hub('Transit', [quote('Coltan', [], [order(220, 300)]), quote('Water', [], [order(5, 1000)]), quote('Salt', [order(3, 2000)], [])]),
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

const render = (from = '', to = '', storages?: GameStorage[]) =>
  act(() => {
    root.render(
      <CargoPlanner hubs={HUBS} storages={storages} from={from} to={to} nameOf={(m) => m.code} onPick={onPick} locale="en" />,
    )
  })
const storage = (baseId: string, items: [string, number][]): GameStorage => ({
  baseId, baseName: baseId, home: false, capturedAt: fresh,
  items: items.map(([code, amountKg]) => ({
    code, amountKg, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  })),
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
    render('Dia')
    expect(host.textContent).toContain('No profitable run')
  })

  it("«Туда и обратно»: ikki reys yuki, umumiy foyda va eslab qolinadi", () => {
    render()
    const chip = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) => b.textContent === label)!
    expect(chip('One way').getAttribute('aria-pressed')).toBe('true')
    act(() => chip('Round trip').click())
    expect(localStorage.getItem('cargo.roundTrip')).toBe('1')
    expect(host.querySelector('[data-testid="cargo-summary"]')).toBeNull()
    const text = (sel: string) => (host.querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ')
    // Borish +9 700, qaytishda tuz 500 kg × 1 = +500
    expect(text('[data-testid="cargo-round-summary"]')).toContain('MareksTransit')
    expect(text('[data-testid="cargo-round-summary"]')).toContain('profit for both runs +10,200 ₣')
    expect(text('[data-testid="cargo-leg-out"]')).toContain('Out:MareksTransit')
    expect(text('[data-testid="cargo-leg-out"]')).toContain('profit +9,700 ₣')
    expect(text('[data-testid="cargo-leg-back"]')).toContain('Back:TransitMareks')
    expect(text('[data-testid="cargo-leg-back"]')).toContain('load 500 of 1,000 kg')
    expect(rows()).toContain('Salt500 kg3.004.001,500 ₣+500.00 ₣')
    expect(host.textContent).toContain('The return cargo uses current orders')
    // Boshqa juftlar: Mareks ⇄ Dia (+2 000, qaytish bo'sh)
    const other = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Mareks'))!
    expect(other.textContent).toContain('Dia')
    expect(other.textContent).toContain('+2,000 ₣')
    act(() => other.click())
    expect(onPick).toHaveBeenCalledWith('Mareks', 'Dia')
  })

  it("«Туда и обратно»: qaytishda yuk bo'lmasa — bo'sh uchiladi", () => {
    localStorage.setItem('cargo.roundTrip', '1')
    render('Mareks', 'Dia')
    const back = (host.querySelector('[data-testid="cargo-leg-back"]')?.textContent ?? '').replace(/\s+/g, ' ')
    expect(back).toContain('Back:DiaMareks')
    expect(back).toContain('no profitable cargo — fly empty')
    expect(rows()).toEqual(['Water1,000 kg2.004.002,000 ₣+2,000 ₣'])
  })

  it("«Мой склад»: Mareks'dagi omboringiz reysga qo'shiladi, o'chirilsa — faqat sotib olinadigan", () => {
    // Mareks'da Water'ni olishmaydi — ombordagi 800 kg joyida 0 ga baholanadi
    render('', '', [storage('Mareks', [['Water', 800]]), storage('Valetudo', [['Water', 50]])])
    expect(rows()).toEqual([
      'Coltan100 kg150.00220.0015,000 ₣+7,000 ₣',
      'Waterstorage800 kg—5.00—+4,000 ₣',
      'Water100 kg2.005.00200.00 ₣+300.00 ₣',
    ])
    expect(summary()).toContain('profit +11,300 ₣')
    expect(summary()).toContain('invest 15,200 ₣')
    expect(summary()).toContain('from storage 800 kg')
    expect(host.textContent).toContain('Goods from storage are not bought')

    const chip = [...host.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) => b.textContent === 'My storage')!
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    act(() => chip.click())
    expect(localStorage.getItem('cargo.useStorage')).toBe('0')
    expect(summary()).toContain('profit +9,700 ₣')
    expect(summary()).not.toContain('from storage')

    // Ombor faqat bozori yo'q bazada — tugma chiqmaydi
    render('', '', [storage('Valetudo', [['Water', 50]])])
    expect(host.textContent).not.toContain('My storage')
  })

  it("parvoz vaqti: soatiga foyda, «За час» bo'yicha tanlash, to'xtash va borib-qaytish; brauzerda saqlanadi", () => {
    render()
    const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.startsWith(label))!
    const chip = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')].find((b) => b.textContent === label)
    const field = (label: string) => host.querySelector<HTMLInputElement>(`[data-testid="flight-times"] input[aria-label="${label}"]`)!
    expect(button('Flight times').textContent).toContain('0 of 3')
    expect(chip('Per hour')).toBeUndefined()
    // Vaqt yo'q — reys xulosasida "vaqtni kiriting" tugmasi, u kiritish maydonlarini ochadi
    act(() => button('set flight time').click())
    expect([...host.querySelectorAll('[data-testid="flight-times"] input')].map((i) => i.getAttribute('aria-label')))
      .toEqual(['Mareks ⇄ Transit', 'Mareks ⇄ Dia', 'Transit ⇄ Dia', 'Stop at hub'])

    type(field('Mareks ⇄ Transit'), '60')
    type(field('Mareks ⇄ Dia'), '5')
    expect(button('Flight times').textContent).toContain('2 of 3')
    // Foyda bo'yicha: Mareks → Transit, +9 700 bir soatda
    expect(summary()).toContain('MareksTransit')
    expect(summary()).toContain('≈ +9,700 ₣/h')

    act(() => chip('Per hour')!.click())
    // Mareks → Dia: +2 000 besh daqiqada — soatiga 24 000
    expect(summary()).toContain('MareksDia')
    expect(summary()).toContain('≈ +24,000 ₣/h')
    const other = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('MareksTransit'))!
    expect(other.textContent).toContain('≈ +9,700 ₣/h')

    type(field('Stop at hub'), '5')
    expect(summary()).toContain('≈ +12,000 ₣/h')
    type(field('Mareks ⇄ Dia'), 'abc')
    expect(field('Mareks ⇄ Dia').getAttribute('aria-invalid')).toBe('true')
    type(field('Mareks ⇄ Dia'), '5')
    expect(localStorage.getItem('cargo.rankPerHour')).toBe('1')
    expect(JSON.parse(localStorage.getItem('trade.flightMinutes')!)).toEqual({ 'Mareks|Transit': 60, 'Dia|Mareks': 5 })
    expect(localStorage.getItem('trade.stopMinutes')).toBe('5')

    // Qayta ochilganda saqlangani olinadi; borib-qaytishda ikki parvoz va ikki to'xtash
    act(() => root.unmount())
    root = createRoot(host)
    render()
    expect(summary()).toContain('≈ +12,000 ₣/h')
    act(() => chip('Round trip')!.click())
    const round = (host.querySelector('[data-testid="cargo-round-summary"]')?.textContent ?? '').replace(/\s+/g, ' ')
    // Mareks ⇄ Dia: 2 000 / (2 × (5 + 5)) daqiqa = 6 000 soatiga; Mareks ⇄ Transit: 10 200 / 130 daqiqa ≈ 4 708
    expect(round).toContain('MareksDia')
    expect(round).toContain('≈ +6,000 ₣/h')
  })
})

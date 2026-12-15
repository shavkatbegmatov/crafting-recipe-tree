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
// Bildirishnoma sozlamasi o'z sinovida (QueryClient talab qiladi)
vi.mock('../components/trade/RouteAlertSettings', () => ({ default: () => <div data-testid="route-alerts" /> }))
// «Мои ордера» va «История сделок» panellari o'z sinovlarida — bu yerda faqat rejim, hablar va qidiruv uzatilishi
vi.mock('../components/trade/OrderWatch', () => ({
  default: ({ hubs, matches }: { hubs: { id: string; items: { code: string }[] }[]; matches: (m: unknown) => boolean }) => (
    <div data-testid="order-watch">{hubs.map((h) => h.id).join(',')}|{hubs.flatMap((h) => h.items).filter(matches).length}</div>
  ),
}))
vi.mock('../components/trade/TradeHistory', () => ({
  default: ({ hubs }: { hubs: { id: string }[] }) => (
    <div data-testid="trade-history-mock">{hubs.map((h) => h.id).join(',')}</div>
  ),
}))

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
// bestAsk/bestBid — backend'dagidek order kitobining eng yaxshi narxi
const item = (code: string, asks: ReturnType<typeof order>[], bids: ReturnType<typeof order>[]) => ({
  code, asks, bids, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  index: null,
  bestAsk: asks.length ? Math.min(...asks.map((o) => o.price)) : null,
  bestBid: bids.length ? Math.max(...bids.map((o) => o.price)) : null,
  askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null,
})

// Ikki hab: Mareks — arzon sotuvchilar, tranzit — qimmat NPC xaridorlar (2026-12-06 ga yaqin)
const BOOKS: Record<string, ReturnType<typeof item>[]> = {
  mareks: [item('CarbonMass', [order(1.76, 7630)], [order(1.74, 100), order(1.5, 50000)])],
  transit: [item('CarbonMass', [], [order(304.41, 500), order(98.24, 490)])],
}

// Hab ma'lumotini yig'ish useMarketHubs'da — bu yerda tayyor hablar beriladi
const HUBS = [
  { id: 'mareks', name: 'Mareks' },
  { id: 'transit', name: 'Transit' },
]

const stat = (code: string, typicalAsk: number | null, typicalBid: number | null, seen = {}) => ({
  code, hours: 48, snapshots: 40, typicalAsk, lowAsk: typicalAsk, highAsk: typicalAsk,
  typicalBid, lowBid: typicalBid, highBid: typicalBid, askMoves: 6, bidMoves: 4,
  seenLowAsk: typicalAsk, seenHighAsk: typicalAsk, seenLowBid: typicalBid, seenHighBid: typicalBid, seenHours: 48,
  ...seen,
})

// Odatiy narxlar: Mareks'da CarbonMass odatda 2,50 — hozirgi 1,76 arzon; tranzitda odatda 100 ga olinadi.
// Tranzitda tashriflar orasida xaridorlar 150 dan 304,41 gacha to'lagan (30 soat kuzatilgan)
const STATS = [
  { baseId: 'mareks', from: '', hours: 168, snapshots: 300, items: [stat('CarbonMass', 2.5, 1.7)] },
  {
    baseId: 'transit', from: '', hours: 168, snapshots: 20,
    items: [stat('CarbonMass', null, 100, { seenLowBid: 150, seenHighBid: 304.41, seenHours: 30 })],
  },
]

// Hab narxlari necha soat oldin olingani (sukut — hozir); test o'zgartiradi, afterEach tozalaydi
const AGE_HOURS: Record<string, number> = {}

vi.mock('../hooks/useMarket', () => ({
  useMarketHubs: () => ({
    bases: { data: HUBS, isLoading: false, isError: false, isSuccess: true },
    hubs: HUBS.map((h) => ({
      ...h,
      capturedAt: new Date(Date.now() - (AGE_HOURS[h.id] ?? 0) * 3600_000).toISOString(),
      items: BOOKS[h.id],
    })),
    loading: false,
    someFailed: false,
  }),
  useMarketStats: () => ({ data: STATS, isLoading: false, isError: false }),
}))

const storage = (baseId: string, baseName: string, amountKg: number) => ({
  baseId,
  baseName,
  home: baseId === 'mareks',
  capturedAt: new Date().toISOString(),
  items: [{ code: 'CarbonMass', amountKg, pieces: false, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null }],
})
// Bozor narxi olinmagan bazalardagi omborlar (sukut — yo'q)
const EXTRA_STORAGES: ReturnType<typeof storage>[] = []

vi.mock('../hooks/useGameStorage', () => ({
  useGameStorage: () => ({
    data: [storage('mareks', 'Mareks', 600), ...EXTRA_STORAGES],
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
  for (const k of Object.keys(AGE_HOURS)) delete AGE_HOURS[k]
  EXTRA_STORAGES.length = 0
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
// "Рейс" paneli ham jadval chiqaradi — bu yerda faqat sahifaning asosiy jadvali
const inCargo = (el: Element) => el.closest('section[aria-labelledby="cargo-title"]') != null
const rows = () =>
  [...host.querySelectorAll('tbody tr')].filter((r) => !inCargo(r)).map((r) => (r.textContent ?? '').replace(/\s+/g, ' ').trim())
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

  it('?q= — item sahifasidan kelganda qidiruv shu item bo\'yicha', () => {
    // Kod belgilarsiz solishtiriladi: boshqa habda "Carbon Mass" deb yozilgan bo'lishi mumkin
    render('/trade?q=carbon_mass')
    expect([...host.querySelectorAll<HTMLInputElement>('input[placeholder]')].find((i) => !inCargo(i))!.value).toBe('carbon_mass')
    expect(rows()[0]).toContain('Carbon Mass')
    act(() => root.unmount())
    root = createRoot(host)
    render('/trade?q=Zircon')
    expect(rows()).toEqual(['No profitable routes found'])
  })

  it('qayerdan filtri: tranzitdan yo\'l yo\'q', () => {
    render('/trade?from=transit')
    expect(rows()).toEqual(['No profitable routes found'])
  })

  it('yangi hablar orasidagi yo\'lda ishonchlilik belgisi yo\'q', () => {
    render()
    expect(host.querySelector('[data-testid="route-risk"]')).toBeNull()
  })

  it('eski tranzitga yo\'l: narx o\'zgaruvchan, ochilganda — oraliq va eng yomon holatdagi foyda', () => {
    AGE_HOURS.transit = 7 * 24
    render()
    const badge = host.querySelector('[data-testid="route-risk"]')!
    expect(badge.getAttribute('data-stability')).toBe('volatile')
    expect(badge.textContent).toContain('volatile')
    const main = [...host.querySelectorAll<HTMLButtonElement>('tbody button[aria-expanded]')].find((b) => !inCargo(b))!
    act(() => main.click())
    expect(host.querySelector('[data-testid="risk-side"]')!.textContent)
      .toBe('Over 30 days buyers at Transit paid 150.00–304.41 ₣/kg (observed for 30 h)')
    // Butun xaridorlar kitobi 304,41 → 150 nisbatida pasaygan holat
    const cost = 990 * 1.76
    const revenue = 500 * 304.41 + 490 * 98.24
    expect(host.querySelector('[data-testid="risk-worst"]')!.textContent)
      .toContain(fmt(revenue * (150 / 304.41) - cost))
  })

  it('faqat yangilari: narxi eski tranzitga yo\'l chiqmaydi, URL bilan', () => {
    AGE_HOURS.transit = 7 * 24
    render('/trade?to=transit')
    expect(rows()[0]).toContain('Transit')
    expect(text()).toContain('Profitable routes: 1')
    act(() => button('Fresh only').click())
    expect(rows()).toEqual(['No profitable routes found'])
    expect(text()).toContain('Profitable routes: 0')
    // Eski hab tanlovdan ham chiqadi, "Куда" filtri qo'llanmaydi
    const selects = [...host.querySelectorAll('select')]
    expect(selects.every((s) => ![...s.options].some((o) => o.value === 'transit'))).toBe(true)
    expect(selects[1].value).toBe('')
    // O'chirilsa "Куда" (URL'da qolgan) qaytadi
    act(() => button('Fresh only').click())
    expect(rows()[0]).toContain('Transit')
    expect(selects[1].value).toBe('transit')
  })

  it("narx uchun qayerga: eski tranzit va bozori olinmagan ombor, «Fresh only» bilan ham; hammasi yangi — panel yo'q", () => {
    AGE_HOURS.transit = 7 * 24
    EXTRA_STORAGES.push(storage('valetudo', 'Valetudo Deep', 50))
    render('/trade?fresh=1')
    const plan = () => [...host.querySelectorAll('[data-testid="refresh-target"]')]
      .map((r) => [...r.children].map((c) => c.textContent).join(' ').replace(/\s+/g, ' '))
    const [transit, valetudo, ...rest] = plan()
    expect(rest).toEqual([])
    expect(transit).toContain('Transit 7 days ago routes: 1')
    expect(transit).toContain('best: Carbon Mass, Mareks → Transit')
    expect(valetudo).toContain('Valetudo Deep no prices yet in storage: 1 items')

    act(() => root.unmount())
    root = createRoot(host)
    AGE_HOURS.transit = 0
    EXTRA_STORAGES.length = 0
    render()
    expect(host.querySelector('[data-testid="refresh-plan"]')).toBeNull()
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
    expect(text()).not.toContain('no local prices')
  })

  it('omborimdagilar: bozori olinmagan bazadagi ombor alohida sanaladi va yashirilmaydi', () => {
    EXTRA_STORAGES.push(storage('valetudo', 'Valetudo Deep', 50))
    render('/trade?mode=storage')
    expect(text()).toContain('Sellable items: 2 · pricier elsewhere: 1 · no local prices: 1')
    // "Faqat qimmatroq joylar" yoqilgan (sukut), lekin bu item ham ko'rinadi — oxirida
    const all = rows()
    expect(all).toHaveLength(2)
    expect(all[1]).toContain('Valetudo Deep')
  })

  it('hablarni solishtirish: xulosa va narx matritsasi', () => {
    render()
    act(() => button('Compare hubs').click())
    const summary = [...host.querySelectorAll('[data-testid="hub-summary"]')].map((r) => r.textContent ?? '')
    expect(summary).toHaveLength(2)
    expect(summary[0]).toContain('Mareks')
    expect(summary[1]).toContain('Transit')
    const [row] = [...host.querySelectorAll('[data-testid="compare-row"]')]
    expect(row.textContent).toContain('Carbon Mass')
    // Eng arzon olish — Mareks (1,76), eng qimmat sotish — tranzit (304,41)
    expect(row.querySelector('[data-best-buy]')!.textContent).toBe('1.76')
    expect(row.querySelector('[data-best-sell]')!.textContent).toContain('304.41')
    const gap = ((304.41 - 1.76) / 1.76) * 100
    // Hablar soni va farq — item nomidan keyin, hab ustunlaridan oldin (jadval surilmasa ham ko'rinadi)
    const cells = [...row.children]
    expect(cells[1].textContent).toBe('2')
    expect(cells[2].getAttribute('data-testid')).toBe('compare-gap')
    expect(cells[2].textContent).toBe(`+${Math.round(gap).toLocaleString('en-US')}%`)
    // Katakcha shu habning marketiga olib boradi
    expect(row.querySelector('a')!.getAttribute('href')).toBe('/market?base=mareks&item=CarbonMass')
  })

  it('foydali savdolar: odatdagidan arzon va qimmat, URL bilan', () => {
    render('/trade?mode=deals')
    const dealRows = () => [...host.querySelectorAll('[data-testid="deal-row"]')].map((r) => r.textContent ?? '')
    // Mareks: 1,76 odatiy 2,50 dan 29,6% arzon, 7630 kg
    expect(dealRows()).toHaveLength(1)
    expect(dealRows()[0]).toContain('Mareks')
    expect(dealRows()[0]).toContain('-29.6%')
    expect(dealRows()[0]).toContain(fmt(7630 * (2.5 - 1.76)))
    // Tranzit: 304,41 odatiy 100 dan qimmat — faqat 500 kg shu narxda olinadi
    act(() => button('Pricier than usual').click())
    expect(dealRows()).toHaveLength(1)
    expect(dealRows()[0]).toContain('Transit')
    expect(dealRows()[0]).toContain('+204%')
    expect(dealRows()[0]).toContain(fmt(500 * (304.41 - 100)))
    // Qayta sotish: Mareks'da spred bir pog'onadan kichik — foyda yo'q
    act(() => button('Flip').click())
    expect(dealRows()).toHaveLength(0)
    expect(text()).toContain('No such deals right now')
  })

  it("mening orderlarim: rejim URL'dan, panelga barcha hablar va qidiruv uzatiladi", () => {
    render('/trade?mode=orders&q=zzz')
    const panel = host.querySelector('[data-testid="order-watch"]')
    expect(panel).not.toBeNull()
    expect(panel!.textContent!.split('|')[1]).toBe('0')
    expect(host.querySelector('[data-testid="route-alerts"]')).toBeNull()
    expect(button('My orders').getAttribute('aria-pressed')).toBe('true')
  })

  it("oldi-sotdi hisobi: ?mode=history rejimida TradeHistory ochiladi", () => {
    render('/trade?mode=history')
    const panel = host.querySelector('[data-testid="trade-history-mock"]')
    expect(panel).not.toBeNull()
    expect(panel!.textContent).toBe('mareks,transit')
    expect(button('Deal history').getAttribute('aria-pressed')).toBe('true')
  })
})

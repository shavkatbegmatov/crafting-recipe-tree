import { describe, it, expect } from 'vitest'
import { cargoPlan, cargoPlans, roundTrip, roundTrips } from './cargoPlan'
import type { GameStorageItem } from '../api/gameStorage'
import { matchSegments, stockSupply, type HubBook } from './trade'

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, asks: Order[], bids: Order[], pieces = false) => ({
  code, asks, bids, itemId: null, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null, pieces,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null,
})
const hub = (id: string, items: ReturnType<typeof quote>[], capturedAt = '2026-12-07T08:00:00Z'): HubBook => ({ id, name: id, capturedAt, items })

describe('matchSegments', () => {
  it("arzon sotuvchidan qimmat xaridorga, bo'laklab; foyda tugaganda to'xtaydi", () => {
    const segs = matchSegments([order(12, 50), order(10, 100)], [order(20, 120), order(11, 500)])
    expect(segs).toEqual([
      { qty: 100, buy: 10, sell: 20, own: false },
      { qty: 20, buy: 12, sell: 20, own: false },
      // 12 < 11 emas — to'xtaydi
    ])
  })
})

describe('cargoPlan', () => {
  // Mareks → Transit:
  //  Coltan: 150 → 220, 100 kg (70 ₣/kg, 47% foyda)
  //  Water: 2 → 5, 1 000 kg (3 ₣/kg, 150% foyda)
  //  Alumite: 3 → 4, keyin 3 → 3.5 (oz foyda)
  //  Capacitor (dona) — kirmaydi
  const mareks = hub('mareks', [
    quote('Coltan', [order(150, 100)], []),
    quote('Water', [order(2, 1000)], []),
    quote('Alumite', [order(3, 5000)], []),
    quote('Capacitor', [order(10, 50)], [], true),
  ])
  const transit = hub('transit', [
    quote('Coltan', [], [order(220, 300)]),
    quote('Water', [], [order(5, 1000)]),
    quote('Alumite', [], [order(4, 200), order(3.5, 300)]),
    quote('Capacitor', [], [order(100, 50)], true),
  ], '2026-12-07T02:00:00Z')

  it("trum cheklaydi: 1 kg ga eng foydalisi birinchi", () => {
    const p = cargoPlan(mareks, transit, 300)!
    // Coltan 100 kg (7 000) + Water 200 kg (600)
    expect(p.lines.map((l) => [l.code, l.qty, l.profit])).toEqual([['Coltan', 100, 7000], ['Water', 200, 600]])
    expect(p).toMatchObject({ qty: 300, cost: 15400, revenue: 23000, profit: 7600, limitedBy: 'capacity', oldestAt: '2026-12-07T02:00:00Z' })
  })

  it("trum katta bo'lsa — foydali buyurtmalar tugaguncha; narx oralig'i", () => {
    const p = cargoPlan(mareks, transit, 100000)!
    expect(p.limitedBy).toBe('market')
    const alumite = p.lines.find((l) => l.code === 'Alumite')!
    expect(alumite).toMatchObject({ qty: 500, buyFrom: 3, buyTo: 3, sellFrom: 4, sellTo: 3.5, profit: 200 + 150 })
    expect(p.lines.some((l) => l.code === 'Capacitor')).toBe(false)
  })

  it("byudjet cheklasa — 1 ₣ ga foydalisi tanlanadi, agar ko'proq foyda bersa", () => {
    // 2 000 ₣: kg bo'yicha — Coltan 13.3 kg (933 ₣); ₣ bo'yicha — Water 1 000 kg (3 000 ₣)
    const p = cargoPlan(mareks, transit, 100000, 2000)!
    expect(p.lines.map((l) => l.code)).toEqual(['Water'])
    expect(p).toMatchObject({ qty: 1000, cost: 2000, profit: 3000, limitedBy: 'budget' })
  })

  it("foyda yo'q yoki noto'g'ri kiritilgan — null", () => {
    expect(cargoPlan(transit, mareks, 1000)).toBeNull()
    expect(cargoPlan(mareks, transit, 0)).toBeNull()
    expect(cargoPlan(mareks, transit, 100, 0)).toBeNull()
  })
})

describe('cargoPlans', () => {
  it("barcha yo'nalishlar foydasi bo'yicha; hab bo'yicha filtr", () => {
    const a = hub('a', [quote('Water', [order(2, 1000)], [order(1, 1000)])])
    const b = hub('b', [quote('Water', [order(9, 1000)], [order(5, 1000)])])
    const c = hub('c', [quote('Water', [], [order(4, 1000)])])
    const plans = cargoPlans([a, b, c], 100)
    expect(plans.map((p) => `${p.from}>${p.to}:${p.profit}`)).toEqual(['a>b:300', 'a>c:200'])
    expect(cargoPlans([a, b, c], 100, null, '', 'c').map((p) => p.from)).toEqual(['a'])
    expect(cargoPlans([a, b, c], 100, null, 'b')).toEqual([])
  })
})

describe('roundTrip', () => {
  // A'da suv arzon, tuz qimmat olinadi; B'da aksincha. C faqat suv oladi
  const a = hub('a', [quote('Water', [order(2, 1000)], []), quote('Salt', [], [order(9, 1000)])])
  const b = hub('b', [quote('Water', [], [order(5, 1000)]), quote('Salt', [order(6, 1000)], [])])
  const c = hub('c', [quote('Water', [], [order(4, 1000)])])

  it("borish va qaytish yuki; ikki reys foydasi", () => {
    const r = roundTrip(a, b, 100)!
    expect(r.from).toBe('a')
    expect(r.to).toBe('b')
    expect(r.out!.lines.map((l) => l.code)).toEqual(['Water'])
    expect(r.back!.lines.map((l) => l.code)).toEqual(['Salt'])
    expect(r.out!.profit).toBeCloseTo(300)
    expect(r.back!.profit).toBeCloseTo(300)
    expect(r.profit).toBeCloseTo(600)
  })

  it("byudjet: birinchi reys foydasi qaytish yukiga qo'shiladi", () => {
    // 300 ₣: suv 100 kg (200 ₣) → +300; qaytishda 600 ₣ bilan tuz 100 kg → +300
    const r = roundTrip(a, b, 100, 300)!
    expect(r.out!.cost).toBeCloseTo(200)
    expect(r.back!.cost).toBeCloseTo(600)
    expect(r.back!.profit).toBeCloseTo(300)
  })

  it("qaytishda foydali yuk yo'q — bo'sh uchiladi; ikkalasida ham yo'q — null", () => {
    const r = roundTrip(a, c, 100)!
    expect(r.out!.profit).toBeCloseTo(200)
    expect(r.back).toBeNull()
    expect(r.profit).toBeCloseTo(200)
    expect(roundTrip(b, c, 100)).toBeNull()
  })
})

describe('roundTrips', () => {
  const a = hub('a', [quote('Water', [order(2, 1000)], []), quote('Salt', [], [order(9, 1000)])])
  const b = hub('b', [quote('Water', [], [order(5, 1000)]), quote('Salt', [order(6, 1000)], [])])
  const c = hub('c', [quote('Water', [], [order(4, 1000)])])

  it("har juft bir marta; teng foydada borish yuki kattasidan boshlanadi", () => {
    const trips = roundTrips([a, b, c], 100)
    expect(trips.map((r) => `${r.from}>${r.to}:${Math.round(r.profit)}`)).toEqual(['a>b:600', 'a>c:200'])
    // c → a bo'sh, a → c yukli — a'dan boshlanadi
    expect(roundTrips([c, a], 100)[0].from).toBe('a')
  })

  it("byudjet bilan foydaliroq tomondan boshlanadi", () => {
    // 200 ₣: a'dan — +300, keyin 500 ₣ bilan tuz 83,3 kg → +250 (550); b'dan — +100, keyin +300 (400)
    const [r] = roundTrips([b, a], 100, 200)
    expect(r.from).toBe('a')
    expect(r.profit).toBeCloseTo(550)
  })

  it("«откуда» — boshlanish habi, «куда» — ikkinchi hab", () => {
    expect(roundTrips([a, b, c], 100, null, 'b').map((r) => `${r.from}>${r.to}`)).toEqual(['b>a'])
    expect(roundTrips([a, b, c], 100, null, '', 'c').map((r) => `${r.from}>${r.to}`)).toEqual(['a>c'])
    expect(roundTrips([a, b, c], 100, null, 'c', 'b')).toEqual([])
  })
})

describe('ombordagi yuk', () => {
  const stockItem = (code: string, amountKg: number, pieces = false): GameStorageItem => ({
    code, amountKg, pieces, itemId: null, name: null, nameUz: null, nameEn: null, nameUzCyr: null, imageUrl: null,
  })
  // Bazada Water'ni 100 kg gacha 1,5 dan olishadi, sotuvchilar 2 dan; Ore'ni bazada umuman olishmaydi.
  // Tranzitda Water 5 dan, Ore 10 dan olinadi; tranzitdan Gem 3 dan olib, bazada 4 dan sotish mumkin
  const base = hub('base', [
    quote('Water', [order(2, 1000)], [order(1.5, 100)]),
    quote('Gem', [], [order(4, 5000)]),
  ])
  const transit = hub('transit', [
    quote('Water', [], [order(5, 1000)]),
    quote('Ore', [], [order(10, 300)]),
    quote('Gem', [order(3, 5000)], []),
  ])
  const stock = [stockItem('Water', 600), stockItem('Ore', 200), stockItem('Capacitor', 5, true)]
  const stocks = new Map([['base', stock]])

  it("joyida sotish narxi: avval joyida olinmaydigan qism (0), keyin joydagi narxlar pastidan", () => {
    expect(stockSupply(1000, [order(5, 300), order(4, 200)])).toEqual([
      { qty: 500, price: 0, own: true },
      { qty: 200, price: 4, own: true },
      { qty: 300, price: 5, own: true },
    ])
    expect(stockSupply(100, [order(5, 300)])).toEqual([{ qty: 100, price: 5, own: true }])
  })

  it("ombordagisi pulsiz va birinchi; foyda — joyida sotishdan ortig'i; dona kirmaydi", () => {
    const p = cargoPlan(base, transit, 800, null, stock)!
    expect(p.lines.map((l) => [l.code, l.own, l.qty])).toEqual([['Water', true, 600], ['Ore', true, 200]])
    const water = p.lines[0]
    // 500 kg joyida olinmaydi (0), 100 kg joyida 1,5 dan sotilardi
    expect([water.cost, water.revenue, water.profit, water.buyFrom, water.buyTo]).toEqual([150, 3000, 2850, 0, 1.5])
    expect([p.cost, p.ownQty, p.ownValue, p.revenue, p.profit, p.limitedBy]).toEqual([0, 800, 150, 5000, 4850, 'capacity'])
    // Omborsiz — faqat sotib olinadigan Water
    expect(cargoPlan(base, transit, 800)!.lines.map((l) => [l.code, l.own, l.qty])).toEqual([['Water', false, 800]])
  })

  it("byudjet faqat sotib olinadiganga ketadi; bitta itemning ombordagisi va olinadigani — alohida qator", () => {
    const p = cargoPlan(base, transit, 2000, 500, stock)!
    expect(p.lines.map((l) => [l.code, l.own, l.qty])).toEqual([['Water', true, 600], ['Ore', true, 200], ['Water', false, 250]])
    // Tranzit xaridorlari bitta navbat: ombordagi 600 kg dan keyin 400 kg qolgan edi
    expect([p.cost, p.profit, p.limitedBy]).toEqual([500, 2850 + 2000 + 750, 'budget'])
    // Pul juda oz bo'lsa ham ombordagisi yuklanadi
    expect(cargoPlan(base, transit, 2000, 1, stock)!.ownQty).toBe(800)
  })

  it("borib-qaytish: qaytish byudjetiga birinchi reysdagi pul ortig'i (ombordagini sotgan pul ham) qo'shiladi", () => {
    const r = roundTrip(base, transit, 2000, 100, stocks)!
    // Borish: tushum 200·10 + 600·5 + 50·5 = 5 250, xarid 50·2 = 100 → qaytishga 100 + 5 150 ₣
    expect([r.out!.revenue, r.out!.cost, r.out!.ownQty]).toEqual([5250, 100, 800])
    expect(r.back!.qty).toBeCloseTo(5250 / 3)
    expect(r.back!.lines.every((l) => !l.own)).toBe(true)
    // Ombor faqat o'z habidan jo'naganda: tranzitdan boshlansa, borish yukida ombor yo'q
    expect(roundTrip(transit, base, 2000, 100, stocks)!.out!.ownQty).toBe(0)
    expect(cargoPlans([base, transit], 800, null, '', '', stocks)[0].ownQty).toBe(800)
  })
})

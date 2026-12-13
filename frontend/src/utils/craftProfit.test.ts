import { describe, it, expect } from 'vitest'
import type { CraftItem } from '../api/types'
import type { MarketItemPrice } from '../api/market'
import {
  bestHubRows, buildProfitItems, computeCosts, crossHubProfit, hubProfit, ingredientLines, profitRows, sortRows,
  type HubProfit, type ProfitItem,
} from './craftProfit'

// Item id'lari: xomashyo 1.., yasaladiganlar 10..
const ALUMITE = 1, WASTE = 2, WATER = 3, BERYL = 4, IRON = 5, SALT = 6
const ROAD = 10, BLOCK = 11, HULL = 12, CHEM = 13, LEACH = 14

const q = (ask: number | null, bid: number | null) => ({ ask, bid, askVolume: 10, bidVolume: 20 })

/** Haqiqiy narxlarga yaqin (Марекс, 2026-12-06): RoadSector bozorda bema'ni qimmat. */
function sample(): ProfitItem[] {
  return [
    { id: ALUMITE, craftTimeSeconds: 0, ingredients: [], quote: q(2.63, 2) },
    { id: WASTE, craftTimeSeconds: 0, ingredients: [], quote: q(0.88, 0.78) },
    { id: WATER, craftTimeSeconds: 0, ingredients: [], quote: q(16.99, 13.66) },
    { id: BERYL, craftTimeSeconds: 0, ingredients: [], quote: q(24.97, 19.29) },
    { id: IRON, craftTimeSeconds: 0, ingredients: [], quote: q(7.89, 7.78) },
    { id: SALT, craftTimeSeconds: 0, ingredients: [], quote: null },
    { id: ROAD, craftTimeSeconds: 5, ingredients: [{ itemId: WASTE, quantity: 1 }, { itemId: WATER, quantity: 0.5 }], quote: q(10000, 3.03) },
    { id: BLOCK, craftTimeSeconds: 3, ingredients: [{ itemId: ALUMITE, quantity: 1 }, { itemId: ROAD, quantity: 2 }], quote: q(22.99, 5.02) },
    { id: HULL, craftTimeSeconds: 400, ingredients: [{ itemId: BERYL, quantity: 10 }, { itemId: IRON, quantity: 10 }], quote: q(500, null) },
    { id: CHEM, craftTimeSeconds: 35, ingredients: [{ itemId: SALT, quantity: 0.1 }, { itemId: WATER, quantity: 0.9 }], quote: null },
    { id: LEACH, craftTimeSeconds: 40, ingredients: [{ itemId: CHEM, quantity: 20 }, { itemId: ALUMITE, quantity: 1 }], quote: q(900, 700) },
  ]
}

describe('computeCosts', () => {
  it('ingredient uchun arzon yo\'l: qimmat bozor o\'rniga yasaladi', () => {
    const costs = computeCosts(sample(), 'ask')
    const road = costs.get(ROAD)!
    expect(road.buy).toBe(10000)
    expect(road.craft).toBeCloseTo(0.88 + 0.5 * 16.99)
    expect(road.source).toBe('craft')
    expect(road.craftSeconds).toBe(5)

    const block = costs.get(BLOCK)!
    expect(block.craft).toBeCloseTo(2.63 + 2 * (0.88 + 0.5 * 16.99))
    // O'zi 3 s + 2 ta RoadSector × 5 s
    expect(block.craftSeconds).toBe(13)
    expect(block.source).toBe('craft')
  })

  it('bozor arzon bo\'lsa — bozordan; vaqt qo\'shilmaydi', () => {
    const items = sample()
    items.find((i) => i.id === ROAD)!.quote = q(5, 3)
    const block = computeCosts(items, 'ask').get(BLOCK)!
    expect(block.craft).toBeCloseTo(2.63 + 2 * 5)
    expect(block.craftSeconds).toBe(3)
  })

  it('xarid tomoni (bid) bilan hisoblaydi', () => {
    const hull = computeCosts(sample(), 'bid').get(HULL)!
    expect(hull.craft).toBeCloseTo(10 * 19.29 + 10 * 7.78)
  })

  it('narxi yo\'q xomashyo yuqoriga uzatiladi', () => {
    const costs = computeCosts(sample(), 'ask')
    expect(costs.get(CHEM)!.craft).toBeNull()
    expect(costs.get(CHEM)!.craftMissing).toEqual([SALT])
    // Leacher Chemicals'ni bozordan ham ololmaydi — to'sib turgan Salt ko'rsatiladi
    expect(costs.get(LEACH)!.craft).toBeNull()
    expect(costs.get(LEACH)!.craftMissing).toEqual([SALT])
  })

  it('aylanma retsept cheksiz rekursiyaga olib kelmaydi', () => {
    const items: ProfitItem[] = [
      { id: 1, craftTimeSeconds: 1, ingredients: [{ itemId: 2, quantity: 1 }], quote: q(10, 9) },
      { id: 2, craftTimeSeconds: 1, ingredients: [{ itemId: 1, quantity: 1 }], quote: q(4, 3) },
    ]
    const costs = computeCosts(items, 'ask')
    expect(costs.get(1)!.cost).toBe(4)
    expect(costs.get(2)!.cost).toBe(4)
  })
})

describe('profitRows', () => {
  it('foyda, marja va soatlik foyda', () => {
    const items = sample()
    const rows = profitRows(items, computeCosts(items, 'ask'), 'ask')
    expect(rows.map((r) => r.id)).toEqual([ROAD, BLOCK, HULL, CHEM, LEACH])

    const hull = rows.find((r) => r.id === HULL)!
    const cost = 10 * 24.97 + 10 * 7.89
    expect(hull.craft).toBeCloseTo(cost)
    expect(hull.sell).toBe(500)
    expect(hull.profit).toBeCloseTo(500 - cost)
    expect(hull.margin).toBeCloseTo(((500 - cost) / cost) * 100)
    expect(hull.perHour).toBeCloseTo(((500 - cost) / 400) * 3600)
    expect(hull.spread).toBeNull()
  })

  it('darhol sotish (bid): xaridor yo\'q bo\'lsa foyda noma\'lum', () => {
    const items = sample()
    const rows = profitRows(items, computeCosts(items, 'ask'), 'bid')
    const hull = rows.find((r) => r.id === HULL)!
    expect(hull.sell).toBeNull()
    expect(hull.profit).toBeNull()
    const road = rows.find((r) => r.id === ROAD)!
    expect(road.sell).toBe(3.03)
    expect(road.sellVolume).toBe(20)
    expect(road.spread).toBeCloseTo(10000 / 3.03)
  })

  it('tannarx noma\'lum bo\'lsa — sababi bilan', () => {
    const items = sample()
    const leach = profitRows(items, computeCosts(items, 'ask'), 'ask').find((r) => r.id === LEACH)!
    expect(leach.profit).toBeNull()
    expect(leach.craftMissing).toEqual([SALT])
  })
})

describe('ingredientLines', () => {
  it('har ingredient manbasi va summasi', () => {
    const items = sample()
    const costs = computeCosts(items, 'ask')
    const lines = ingredientLines(items.find((i) => i.id === BLOCK)!, costs)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatchObject({ itemId: ALUMITE, source: 'buy', unitCost: 2.63, subtotal: 2.63 })
    expect(lines[1].source).toBe('craft')
    expect(lines[1].subtotal).toBeCloseTo(2 * (0.88 + 0.5 * 16.99))
  })
})

describe('sortRows', () => {
  it('kamayish tartibida, qiymatsizlar oxirida', () => {
    const items = sample()
    const rows = profitRows(items, computeCosts(items, 'ask'), 'ask')
    const sorted = sortRows(rows, 'profit', true)
    expect(sorted[0].id).toBe(ROAD)
    expect(sorted.slice(-2).map((r) => r.profit)).toEqual([null, null])
    const asc = sortRows(rows, 'profit', false)
    expect(asc[0].id).toBe(BLOCK)
  })
})

describe('buildProfitItems', () => {
  it('narx o\'yin kodi bo\'yicha (belgilarsiz), kod bo\'lmasa item id bo\'yicha topiladi', () => {
    const item = (id: number, gameCode: string | null) => ({ id, gameCode } as CraftItem)
    const price = (code: string, itemId: number | null, ask: number) =>
      ({ code, itemId, bestAsk: ask, bestBid: null, askVolumeKg: 5, bidVolumeKg: null } as MarketItemPrice)
    const items = buildProfitItems(
      [item(1, 'MeteoricIron'), item(2, null), item(3, 'Quartz')],
      [{ itemId: 3, craftTimeSeconds: 7, ingredients: [{ itemId: 1, quantity: 2 }] }],
      [price('Meteoric Iron', null, 7.89), price('Zircon', 2, 39.78)],
    )
    expect(items[0].quote?.ask).toBe(7.89)
    expect(items[1].quote?.ask).toBe(39.78)
    expect(items[2].quote).toBeNull()
    expect(items[2].ingredients).toEqual([{ itemId: 1, quantity: 2 }])
    expect(items[2].craftTimeSeconds).toBe(7)
    expect(items[0].ingredients).toEqual([])
  })
})

describe('bestHubRows', () => {
  /** Bir xil retseptlar, har habda o'z narxlari. */
  const hub = (hubId: string, patch: (items: ProfitItem[]) => void): HubProfit => {
    const items = sample()
    patch(items)
    const costs = computeCosts(items, 'ask')
    return { hubId, itemById: new Map(items.map((i) => [i.id, i])), costs, rows: profitRows(items, costs, 'ask') }
  }
  const quoteOf = (items: ProfitItem[], id: number) => items.find((i) => i.id === id)!

  it('har item uchun eng katta foydali habni tanlaydi va foydali hablarni sanaydi', () => {
    const mareks = hub('mareks', () => {})
    // Kordada blok qimmat sotiladi, RoadSector esa arzon — blok foydasi shu yerda katta
    const korda = hub('korda', (items) => {
      quoteOf(items, BLOCK).quote = q(60, 50)
      quoteOf(items, ROAD).quote = q(1, 0.5)
    })
    const rows = bestHubRows([mareks, korda])
    const block = rows.find((r) => r.id === BLOCK)!
    expect(block.hubId).toBe('korda')
    expect(block.profit).toBeCloseTo(60 - (2.63 + 2 * 1))
    expect(block.profitableHubs).toBe(2)

    // RoadSector: Марекс'da bema'ni 10 000 — foyda u yerda katta (narx ishonchsizligi spread ko'rsatadi)
    const road = rows.find((r) => r.id === ROAD)!
    expect(road.hubId).toBe('mareks')
    // Kordada 1 ₣ — tannarxdan (~9,4 ₣) arzon, u yerda foydasiz
    expect(road.profitableHubs).toBe(1)
    expect(rows).toHaveLength(mareks.rows.length)
  })

  it("foyda hech qayerda topilmasa — tannarxi arzon hab; teng bo'lsa birinchisi", () => {
    // CHEM bozorda yo'q (sotish narxi null): foyda yo'q, tannarx tuz narxiga bog'liq
    const a = hub('a', (items) => { quoteOf(items, SALT).quote = q(50, 40) })
    const b = hub('b', (items) => { quoteOf(items, SALT).quote = q(10, 8) })
    const c = hub('c', () => {})
    const chem = bestHubRows([a, b, c]).find((r) => r.id === CHEM)!
    expect(chem.profit).toBeNull()
    expect(chem.hubId).toBe('b')
    expect(chem.profitableHubs).toBe(0)

    const hull = bestHubRows([hub('x', () => {}), hub('y', () => {})]).find((r) => r.id === HULL)!
    expect(hull.hubId).toBe('x')
  })

  it("hubProfit: sayt itemlari va habdagi narxlardan to'liq hisob", () => {
    const items = [{ id: 1, gameCode: 'Alumite' }, { id: 2, gameCode: 'Block' }] as CraftItem[]
    const price = (code: string, ask: number, bid: number) =>
      ({ code, itemId: null, bestAsk: ask, bestBid: bid, askVolumeKg: 5, bidVolumeKg: 5 } as MarketItemPrice)
    const h = hubProfit('mareks', items, [{ itemId: 2, craftTimeSeconds: 3, ingredients: [{ itemId: 1, quantity: 2 }] }],
      [price('Alumite', 2.5, 2), price('Block', 9, 7)], 'ask', 'bid')
    expect(h.hubId).toBe('mareks')
    expect(h.rows).toHaveLength(1)
    expect(h.rows[0].craft).toBeCloseTo(5)
    expect(h.rows[0].profit).toBeCloseTo(2)
    expect(h.itemById.get(2)?.ingredients).toEqual([{ itemId: 1, quantity: 2 }])
    expect(h.costs.get(1)?.source).toBe('buy')
  })
})

describe('crossHubProfit', () => {
  const items = [
    { id: 1, gameCode: 'Alumite' }, { id: 2, gameCode: 'Water' }, { id: 3, gameCode: 'Salt' },
    { id: 10, gameCode: 'RoadSector' }, { id: 11, gameCode: 'Block' }, { id: 12, gameCode: 'Brine' },
  ] as CraftItem[]
  const recipes = [
    { itemId: 10, craftTimeSeconds: 5, ingredients: [{ itemId: 2, quantity: 1 }] },
    { itemId: 11, craftTimeSeconds: 3, ingredients: [{ itemId: 1, quantity: 1 }, { itemId: 10, quantity: 2 }] },
    // Tuz hech qayerda sotilmaydi — sho'r suv tannarxi noma'lum
    { itemId: 12, craftTimeSeconds: 9, ingredients: [{ itemId: 3, quantity: 1 }] },
  ]
  const price = (code: string, ask: number | null, bid: number | null, vol = 5) =>
    ({ code, itemId: null, bestAsk: ask, bestBid: bid, askVolumeKg: vol, bidVolumeKg: vol } as MarketItemPrice)
  // A: alyumit arzon, suv qimmat, blok arzon sotiladi; B: suv arzon, blok qimmat sotiladi
  const A = { id: 'a', items: [price('Alumite', 2, 1), price('Water', 10, 8), price('RoadSector', 50, 1), price('Block', 20, 15, 70)] }
  const B = { id: 'b', items: [price('Alumite', 3, 2), price('Water', 4, 3), price('Block', 30, 25, 40)] }

  it('ingredient eng arzon habdan olinadi, mahsulot eng qimmat habda sotiladi', () => {
    const cross = crossHubProfit([A, B], items, recipes, 'ask', 'ask')
    const block = cross.rows.find((r) => r.id === 11)!
    // Alyumit A'da 2, RoadSector B'dagi suvdan yasaladi (4 < 50): 2 + 2 × 4 = 10
    expect(block.craft).toBeCloseTo(10)
    expect(block.sell).toBe(30)
    expect(block.profit).toBeCloseTo(20)
    expect(block.hubId).toBe('b')
    expect(block.buyHubs).toEqual(['a', 'b'])
    // Hajm va ask/bid farqi sotish habining kitobidan
    expect(block.sellVolume).toBe(40)
    expect(block.spread).toBeCloseTo(30 / 25)
    expect(block.craftSeconds).toBe(3 + 2 * 5)
    expect(cross.buyHub.get(1)).toBe('a')
    expect(cross.buyHub.get(2)).toBe('b')
    expect(cross.costs.get(10)?.source).toBe('craft')
    expect(cross.itemById.get(11)?.ingredients).toHaveLength(2)

    // Bitta habdagi eng yaxshi natijadan kam emas: B'da 3 + 2 × 4 = 11 → 30 − 11 = 19
    const single = bestHubRows([
      hubProfit('a', items, recipes, A.items, 'ask', 'ask'),
      hubProfit('b', items, recipes, B.items, 'ask', 'ask'),
    ]).find((r) => r.id === 11)!
    expect(single.profit).toBeCloseTo(19)
    expect(block.profit!).toBeGreaterThan(single.profit!)
  })

  it('sotish tomoni bid bo\'lsa — eng yuqori bid; narxi yo\'q item va hab yo\'q holat', () => {
    const block = crossHubProfit([A, B], items, recipes, 'ask', 'bid').rows.find((r) => r.id === 11)!
    expect(block.sell).toBe(25)
    expect(block.hubId).toBe('b')

    const rows = crossHubProfit([A, B], items, recipes, 'ask', 'ask').rows
    const brine = rows.find((r) => r.id === 12)!
    expect(brine.craft).toBeNull()
    expect(brine.hubId).toBeNull()
    expect(brine.buyHubs).toEqual([])
    expect(brine.craftMissing).toEqual([3])

    const none = crossHubProfit([], items, recipes, 'ask', 'ask').rows
    expect(none).toHaveLength(3)
    expect(none.every((r) => r.profit == null && r.hubId == null)).toBe(true)
  })

  it("tayyorini bozordan olish arzon bo'lsa — butun yo'l bitta habda", () => {
    // RoadSector A'da 1 ₣ (yasashdan arzon): ingredientlar ham, blok ham A'dan
    const cheapRoad = { id: 'a', items: [...A.items.filter((m) => m.code !== 'RoadSector'), price('RoadSector', 1, 0.5)] }
    const block = crossHubProfit([cheapRoad, B], items, recipes, 'ask', 'ask').rows.find((r) => r.id === 11)!
    expect(block.craft).toBeCloseTo(2 + 2 * 1)
    expect(block.buyHubs).toEqual(['a'])
    expect(block.craftSeconds).toBe(3)
  })
})

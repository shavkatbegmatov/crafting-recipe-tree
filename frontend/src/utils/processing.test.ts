import { describe, it, expect } from 'vitest'
import type { RecipeBookEntry } from '../api/recipes'
import type { CraftItem } from '../api/types'
import { processingByMaterial } from './processing'
import type { HubBook } from './trade'

const order = (price: number, amountKg: number) => ({ price, amountKg, owner: null, npc: true })
type Order = ReturnType<typeof order>
const quote = (code: string, asks: Order[], bids: Order[], pieces = false) => ({
  code, asks, bids, itemId: null, name: code, nameUz: code, nameEn: code, nameUzCyr: code, imageUrl: null, index: null, pieces,
  bestAsk: asks[0]?.price ?? null, bestBid: bids[0]?.price ?? null, askVolumeKg: null, bidVolumeKg: null, prevAsk: null, prevBid: null,
})
const hub = (id: string, items: ReturnType<typeof quote>[]): HubBook => ({ id, name: id, capturedAt: '2026-12-07T08:00:00Z', items })
const item = (id: number, gameCode: string) => ({ id, gameCode, name: gameCode }) as CraftItem

// Coltan (1) + Water (2) → Tantalum (10); Tantalum + Coltan → Capacitor (11, dona); Water → Ice (12)
const COLTAN = 1, WATER = 2, TANTALUM = 10, CAPACITOR = 11, ICE = 12
const ITEMS = [item(COLTAN, 'Coltan'), item(WATER, 'Water'), item(TANTALUM, 'Tantalum'), item(CAPACITOR, 'Capacitor'), item(ICE, 'Ice')]
const RECIPES: RecipeBookEntry[] = [
  { itemId: TANTALUM, craftTimeSeconds: 20, ingredients: [{ itemId: COLTAN, quantity: 2 }, { itemId: WATER, quantity: 1 }] },
  { itemId: CAPACITOR, craftTimeSeconds: 60, ingredients: [{ itemId: TANTALUM, quantity: 1 }, { itemId: COLTAN, quantity: 3 }] },
  { itemId: ICE, craftTimeSeconds: 5, ingredients: [{ itemId: WATER, quantity: 1 }] },
]

describe('processingByMaterial', () => {
  it("har mahsulot uchun eng foydali hab; qolgan ingredientlar eng arzon yo'l bilan; foydalisi birinchi", () => {
    const hubs = [
      // Mareks: Tantalum 500 ga sotiladi, Water 10 dan olinadi → 1 kg Coltan = (500 − 10) / 2 = 245
      hub('mareks', [
        quote('Water', [order(10, 1000)], []),
        quote('Tantalum', [order(600, 5)], [order(500, 40), order(450, 100)]),
        quote('Capacitor', [], [order(800, 3)], true),
      ]),
      // Transit: Tantalum qimmatroq, lekin Water yo'q — bu habda hisoblab bo'lmaydi
      hub('transit', [quote('Tantalum', [], [order(900, 10)])]),
    ]
    const options = processingByMaterial(ITEMS, RECIPES, hubs, [COLTAN]).get(COLTAN)!
    expect(options.map((o) => o.productId)).toEqual([TANTALUM, CAPACITOR])

    expect(options[0]).toMatchObject({ hubId: 'mareks', quantity: 2, sell: 500, sellAmount: 40, othersCost: 10, value: 245 })
    // 1 kg Coltan uchun vaqt: 20 s / 2 kg
    expect(options[0].seconds).toBe(10)

    // Capacitor: Tantalum bozorda 600, o'zimiz yasasak 2 kg Coltan (ask yo'q) — narxi noma'lum, shuning uchun 600 dan olinadi
    // (800 − 600) / 3 kg = 66.67
    expect(options[1]).toMatchObject({ hubId: 'mareks', quantity: 3, sell: 800, othersCost: 600, pieces: true })
    expect(options[1].value).toBeCloseTo(66.667, 2)
  })

  it("ingredient yasalsa — uning vaqti ham qo'shiladi; qiymat manfiy bo'lishi mumkin", () => {
    const hubs = [
      hub('h', [
        quote('Coltan', [order(100, 100)], []),
        quote('Water', [order(10, 100)], []),
        quote('Tantalum', [order(1000, 10)], []),
        quote('Capacitor', [], [order(400, 5)], true),
      ]),
    ]
    const cap = processingByMaterial(ITEMS, RECIPES, hubs, [COLTAN]).get(COLTAN)!.find((o) => o.productId === CAPACITOR)!
    // Tantalum yasash: 2 × 100 + 10 = 210 (bozordagi 1000 dan arzon), vaqti 20 s
    expect(cap.othersCost).toBe(210)
    expect(cap.value).toBeCloseTo((400 - 210) / 3)
    expect(cap.seconds).toBeCloseTo((60 + 20) / 3)

    const cheap = [hub('h', [quote('Water', [order(10, 100)], []), quote('Tantalum', [order(100, 10)], [order(5, 10)])])]
    expect(processingByMaterial(ITEMS, RECIPES, cheap, [COLTAN]).get(COLTAN)![0]).toMatchObject({ productId: TANTALUM, value: -2.5 })
  })

  it("xaridori yo'q mahsulot va ishlatilmaydigan xomashyo — bo'sh ro'yxat", () => {
    const hubs = [hub('h', [quote('Water', [order(10, 100)], [order(8, 100)])])]
    const res = processingByMaterial(ITEMS, RECIPES, hubs, [WATER, ICE])
    expect(res.get(WATER)).toEqual([])
    expect(res.get(ICE)).toEqual([])
    expect(processingByMaterial(ITEMS, RECIPES, [], [WATER]).get(WATER)).toEqual([])
  })
})

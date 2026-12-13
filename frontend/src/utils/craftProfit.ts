/**
 * Craft foydasi: market narxlari va retseptlar bo'yicha tannarx, foyda va soatlik foyda.
 *
 * Har ingredient uchun eng arzon yo'l tanlanadi — bozordan olish yoki o'zi yasash (ingredientlari
 * ham shu qoida bilan, rekursiv). Narxlar ham, retsept miqdorlari ham 1 birlik uchun: kg yoki
 * dona (o'yin qaysi birlikda ko'rsatsa). Craft vaqti sayt hisobidagidek: 1 birlik vaqti × miqdor.
 */

import type { CraftItem } from '../api/types'
import type { MarketItemPrice } from '../api/market'
import type { RecipeBookEntry } from '../api/recipes'

/** Order kitobining tomoni: ask — sotuvchilar so'ragan narx, bid — xaridorlar taklif qilgan narx. */
export type PriceSide = 'ask' | 'bid'

export interface MarketQuote {
  ask: number | null
  bid: number | null
  askVolume: number | null
  bidVolume: number | null
  /** ~24 soat oldingi narxlar (market bergan) — o'zgarishni ko'rsatish uchun */
  prevAsk?: number | null
  prevBid?: number | null
}

export interface ProfitItem {
  id: number
  /** 1 birlik yasash vaqti, soniya */
  craftTimeSeconds: number
  /** 1 birlik uchun ingredientlar; bo'sh — yasalmaydi (xomashyo) */
  ingredients: { itemId: number; quantity: number }[]
  quote: MarketQuote | null
}

export interface ItemCost {
  /** Olishning eng arzon narxi (1 birlik): bozordan yoki yasab; null — narx noma'lum */
  cost: number | null
  source: 'buy' | 'craft' | null
  /** Bozordan olish narxi (tanlangan tomon bo'yicha) */
  buy: number | null
  /** Yasash tannarxi (ingredientlar eng arzon yo'l bilan); null — yasalmaydi yoki narxi noma'lum */
  craft: number | null
  /** Yasash yo'lidagi vaqt, s: o'zi + yasaladigan ingredientlar; craft null bo'lsa 0 */
  craftSeconds: number
  /** Narxi topilmagani uchun yasash tannarxini hisoblashga to'sqinlik qilgan itemlar */
  craftMissing: number[]
}

export interface ProfitRow {
  id: number
  /** Tannarx — 1 birlikni yasash narxi */
  craft: number | null
  /** Bozorda sotish narxi (tanlangan tomon) */
  sell: number | null
  /** Sotish tomonidagi hajm (ask — sotuvda, bid — xaridga) */
  sellVolume: number | null
  /** Sotish narxining ~24 soatlik o'zgarishi, %; tarix bo'lmasa null */
  sellChange: number | null
  profit: number | null
  /** Foyda tannarxga nisbatan, % */
  margin: number | null
  /** Foyda soatiga (yasash yo'lidagi vaqt bo'yicha) */
  perHour: number | null
  craftSeconds: number
  /** Tayyorini bozordan olish narxi (ingredient olish tomoni bo'yicha) */
  buy: number | null
  /** Sotish va xarid narxi orasidagi nisbat (ask / bid) — katta bo'lsa bozor suyuq emas */
  spread: number | null
  craftMissing: number[]
}

export interface IngredientLine {
  itemId: number
  quantity: number
  /** 1 birlik narxi — eng arzon yo'l bilan */
  unitCost: number | null
  source: 'buy' | 'craft' | null
  subtotal: number | null
}

export type SortKey = 'profit' | 'margin' | 'perHour' | 'craft'

/** Sotish va xarid narxi shuncha martadan ko'p farq qilsa, ogohlantirish chiqadi. */
export const WIDE_SPREAD = 5

export function sidePrice(quote: MarketQuote | null, side: PriceSide): number | null {
  if (!quote) return null
  const v = side === 'ask' ? quote.ask : quote.bid
  return v != null && Number.isFinite(v) && v > 0 ? v : null
}

/** O'yin kodini solishtirish uchun: katta-kichik harf va belgilarsiz ("Meteoric Iron" ≡ "MeteoricIron"). */
export const normCode = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Saytdagi itemlar, retseptlar va market narxlarini bitta ro'yxatga yig'adi. Narx item o'yin
 * kodi bo'yicha topiladi (backenddagidek: katta-kichik harf va belgilarsiz), kod bo'lmasa —
 * market bergan item id bo'yicha.
 */
export function buildProfitItems(
  items: CraftItem[],
  recipes: RecipeBookEntry[],
  market: MarketItemPrice[],
): ProfitItem[] {
  const byCode = new Map(market.map((m) => [normCode(m.code), m]))
  const byItemId = new Map(market.filter((m) => m.itemId != null).map((m) => [m.itemId as number, m]))
  const recipeOf = new Map(recipes.map((r) => [r.itemId, r]))
  return items.map((it) => {
    const m = (it.gameCode ? byCode.get(normCode(it.gameCode)) : undefined) ?? byItemId.get(it.id)
    const r = recipeOf.get(it.id)
    return {
      id: it.id,
      craftTimeSeconds: r?.craftTimeSeconds ?? 0,
      ingredients: r?.ingredients ?? [],
      quote: m
        ? {
          ask: m.bestAsk, bid: m.bestBid, askVolume: m.askVolumeKg, bidVolume: m.bidVolumeKg,
          prevAsk: m.prevAsk, prevBid: m.prevBid,
        }
        : null,
    }
  })
}

/**
 * Har item uchun eng arzon olish yo'li. Aylanma retsept (bo'lmasligi kerak) uchrasa, aylanadagi
 * item faqat bozor narxi bilan hisoblanadi — cheksiz rekursiya bo'lmaydi.
 */
export function computeCosts(items: ProfitItem[], buySide: PriceSide): Map<number, ItemCost> {
  const byId = new Map(items.map((i) => [i.id, i]))
  const memo = new Map<number, ItemCost>()
  const visiting = new Set<number>()

  const visit = (id: number): ItemCost => {
    const known = memo.get(id)
    if (known) return known
    const it = byId.get(id)
    const buy = sidePrice(it?.quote ?? null, buySide)
    if (!it || visiting.has(id)) {
      return { cost: buy, source: buy != null ? 'buy' : null, buy, craft: null, craftSeconds: 0, craftMissing: [] }
    }
    visiting.add(id)
    let craft: number | null = null
    let craftSeconds = 0
    const missing = new Set<number>()
    if (it.ingredients.length > 0) {
      let sum = 0
      let seconds = it.craftTimeSeconds
      for (const ing of it.ingredients) {
        const c = visit(ing.itemId)
        if (c.cost == null) {
          // Ingredientning o'zi ham noma'lum: uni to'sgan itemlar (bo'lmasa — o'zi)
          if (c.craftMissing.length > 0) c.craftMissing.forEach((m) => missing.add(m))
          else missing.add(ing.itemId)
          continue
        }
        sum += ing.quantity * c.cost
        if (c.source === 'craft') seconds += ing.quantity * c.craftSeconds
      }
      if (missing.size === 0) {
        craft = sum
        craftSeconds = seconds
      }
    }
    visiting.delete(id)

    let cost: number | null = null
    let source: ItemCost['source'] = null
    if (craft != null && (buy == null || craft < buy)) {
      cost = craft
      source = 'craft'
    } else if (buy != null) {
      cost = buy
      source = 'buy'
    }
    const res: ItemCost = { cost, source, buy, craft, craftSeconds, craftMissing: [...missing].sort((a, b) => a - b) }
    memo.set(id, res)
    return res
  }

  for (const it of items) visit(it.id)
  return memo
}

/** Yasaladigan har item uchun foyda qatori (xomashyo — retseptsiz itemlar — kirmaydi). */
export function profitRows(items: ProfitItem[], costs: Map<number, ItemCost>, sellSide: PriceSide): ProfitRow[] {
  return items
    .filter((it) => it.ingredients.length > 0)
    .map((it) => {
      const c = costs.get(it.id)
      const craft = c?.craft ?? null
      const sell = sidePrice(it.quote, sellSide)
      const sellVolume = it.quote ? (sellSide === 'ask' ? it.quote.askVolume : it.quote.bidVolume) : null
      const prevSell = it.quote ? (sellSide === 'ask' ? it.quote.prevAsk : it.quote.prevBid) ?? null : null
      const sellChange = sell != null && prevSell != null && prevSell > 0 ? ((sell - prevSell) / prevSell) * 100 : null
      const profit = craft != null && sell != null ? sell - craft : null
      const craftSeconds = c?.craftSeconds ?? 0
      const ask = sidePrice(it.quote, 'ask')
      const bid = sidePrice(it.quote, 'bid')
      return {
        id: it.id,
        craft,
        sell,
        sellVolume,
        sellChange,
        profit,
        margin: profit != null && craft != null && craft > 0 ? (profit / craft) * 100 : null,
        perHour: profit != null && craftSeconds > 0 ? (profit / craftSeconds) * 3600 : null,
        craftSeconds,
        buy: c?.buy ?? null,
        spread: ask != null && bid != null ? ask / bid : null,
        craftMissing: c?.craftMissing ?? [],
      }
    })
}

/** Bitta habdagi to'liq hisob ("Все хабы" rejimida har hab alohida hisoblanadi). */
export interface HubProfit {
  hubId: string
  itemById: Map<number, ProfitItem>
  costs: Map<number, ItemCost>
  rows: ProfitRow[]
}

export function hubProfit(
  hubId: string,
  items: CraftItem[],
  recipes: RecipeBookEntry[],
  market: MarketItemPrice[],
  buySide: PriceSide,
  sellSide: PriceSide,
): HubProfit {
  const profitItems = buildProfitItems(items, recipes, market)
  const costs = computeCosts(profitItems, buySide)
  return {
    hubId,
    itemById: new Map(profitItems.map((p) => [p.id, p])),
    costs,
    rows: profitRows(profitItems, costs, sellSide),
  }
}

export interface BestHubRow extends ProfitRow {
  /** Qator olingan hab: eng katta foyda; foyda topilmasa — eng arzon tannarx */
  hubId: string
  /** Shu item foydali (foyda > 0) bo'lgan hablar soni */
  profitableHubs: number
}

/** a qatori b dan yaxshiroqmi: avval foyda, keyin arzon tannarx, keyin yuqori sotish narxi. */
function betterRow(a: ProfitRow, b: ProfitRow): boolean {
  if (a.profit != null || b.profit != null) {
    if (b.profit == null) return true
    if (a.profit == null) return false
    return a.profit > b.profit
  }
  if (a.craft != null || b.craft != null) {
    if (b.craft == null) return true
    if (a.craft == null) return false
    return a.craft < b.craft
  }
  return a.sell != null && (b.sell == null || a.sell > b.sell)
}

/**
 * "Все хабы": har yasaladigan item uchun eng foydali hab qatori. Ingredient ham, mahsulot ham
 * bitta habda olinadi va sotiladi — hablar orasida tashish hisobga olinmaydi (buni savdo yo'llari
 * ko'rsatadi). Teng foydada ro'yxatda oldin kelgan hab qoladi.
 */
export function bestHubRows(hubs: HubProfit[]): BestHubRow[] {
  const best = new Map<number, BestHubRow>()
  for (const h of hubs) {
    for (const r of h.rows) {
      const profitable = r.profit != null && r.profit > 0 ? 1 : 0
      const cur = best.get(r.id)
      if (!cur) {
        best.set(r.id, { ...r, hubId: h.hubId, profitableHubs: profitable })
      } else if (betterRow(r, cur)) {
        best.set(r.id, { ...r, hubId: h.hubId, profitableHubs: cur.profitableHubs + profitable })
      } else {
        cur.profitableHubs += profitable
      }
    }
  }
  return [...best.values()]
}

/** Hablararo hisob uchun bitta habning narxlari. */
export interface HubPrices {
  id: string
  items: MarketItemPrice[]
}

export interface CrossHubRow extends ProfitRow {
  /** Mahsulot sotiladigan hab (sotish narxi eng yuqori); narx bo'lmasa null */
  hubId: string | null
  /** Ingredientlar (yasaladiganlarining ichidagilari ham) sotib olinadigan hablar */
  buyHubs: string[]
}

export interface CrossHubProfit {
  itemById: Map<number, ProfitItem>
  costs: Map<number, ItemCost>
  /** Bozordan olinadigan har item qaysi habda eng arzon (ingredient olish tomoni bo'yicha) */
  buyHub: Map<number, string>
  rows: CrossHubRow[]
}

/**
 * Har item uchun narxi eng yaxshi habning to'liq kotirovkasi: olishga — eng arzoni, sotishga —
 * eng qimmati. Kotirovka bitta habdan butunligicha olinadi: hajm, sutkalik o'zgarish va
 * ask/bid farqi shu habning kitobi bo'yicha qoladi. Teng narxda ro'yxatda oldin kelgan hab.
 */
function pickQuotes(perHub: { id: string; items: ProfitItem[] }[], base: ProfitItem[], side: PriceSide, best: 'min' | 'max') {
  const hubOf = new Map<number, string>()
  const items = base.map((it, i) => {
    let quote: MarketQuote | null = null
    let price: number | null = null
    for (const h of perHub) {
      const q = h.items[i].quote
      const v = sidePrice(q, side)
      if (v == null) continue
      if (price == null || (best === 'min' ? v < price : v > price)) {
        price = v
        quote = q
        hubOf.set(it.id, h.id)
      }
    }
    return { ...it, quote }
  })
  return { items, hubOf }
}

/**
 * "Из разных хабов": har ingredient o'zi eng arzon bo'lgan habda olinadi (yoki yasaladi — qaysi
 * biri arzon bo'lsa), mahsulot esa eng qimmat habda sotiladi. Hablar orasida tashish narxi, vaqti
 * va xavfi hisobga olinmaydi. Foyda hech qachon bitta habdagidan kam bo'lmaydi: tanlov kengroq.
 */
export function crossHubProfit(
  hubs: HubPrices[],
  items: CraftItem[],
  recipes: RecipeBookEntry[],
  buySide: PriceSide,
  sellSide: PriceSide,
): CrossHubProfit {
  const base = buildProfitItems(items, recipes, [])
  const perHub = hubs.map((h) => ({ id: h.id, items: buildProfitItems(items, recipes, h.items) }))
  const buy = pickQuotes(perHub, base, buySide, 'min')
  const sell = pickQuotes(perHub, base, sellSide, 'max')
  const costs = computeCosts(buy.items, buySide)
  const itemById = new Map(sell.items.map((p) => [p.id, p]))

  /** Yasash yo'lida bozordan olinadigan ingredientlarning hablari (rekursiv) */
  const boughtIn = (id: number, acc: Set<string>, seen: Set<number>) => {
    for (const ing of itemById.get(id)?.ingredients ?? []) {
      const c = costs.get(ing.itemId)
      if (c?.source === 'buy') {
        const hub = buy.hubOf.get(ing.itemId)
        if (hub) acc.add(hub)
      } else if (c?.source === 'craft' && !seen.has(ing.itemId)) {
        seen.add(ing.itemId)
        boughtIn(ing.itemId, acc, seen)
      }
    }
    return acc
  }

  const order = new Map(hubs.map((h, i) => [h.id, i]))
  const rows = profitRows(sell.items, costs, sellSide).map((r) => ({
    ...r,
    hubId: r.sell != null ? sell.hubOf.get(r.id) ?? null : null,
    buyHubs: r.craft != null
      ? [...boughtIn(r.id, new Set(), new Set([r.id]))].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
      : [],
  }))
  return { itemById, costs, buyHub: buy.hubOf, rows }
}

/** Itemni yasash tarkibi: har ingredient qanday olinadi va qancha turadi. */
export function ingredientLines(item: ProfitItem, costs: Map<number, ItemCost>): IngredientLine[] {
  return item.ingredients.map((ing) => {
    const c = costs.get(ing.itemId)
    const unitCost = c?.cost ?? null
    return {
      itemId: ing.itemId,
      quantity: ing.quantity,
      unitCost,
      source: c?.source ?? null,
      subtotal: unitCost != null ? unitCost * ing.quantity : null,
    }
  })
}

/** Tartiblash: tanlangan ustun bo'yicha, qiymati yo'q qatorlar har doim oxirida. */
export function sortRows<T extends ProfitRow>(rows: T[], key: SortKey, desc: boolean): T[] {
  return [...rows].sort((a, b) => {
    const x = a[key]
    const y = b[key]
    if (x == null && y == null) return a.id - b.id
    if (x == null) return 1
    if (y == null) return -1
    return desc ? y - x : x - y
  })
}

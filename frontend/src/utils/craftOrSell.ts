/**
 * Inventardagi xomashyodan yasab sotish foydalimi yoki xomashyoning o'zini sotishmi.
 *
 * Ikkala tomon ham "hozir sotish" bilan solishtiriladi: xaridorlarga (bid), qimmatidan boshlab
 * va ularning hajmi doirasida (order kitobini yurib). Mahsulot nechta yasalishi mumkin bo'lsa,
 * shuncha sotishga uriniladi; xaridorlar kamroq olsa — xomashyo ham faqat shuncha yasashga
 * ketadigan miqdor uchun hisoblanadi, shunda ikki tomon bir xil narsani solishtiradi.
 * Miqdor va narx bir birlikda: kg itemda kg va ₣/kg, dona itemda dona va ₣/dona.
 */

import type { RecipeBookEntry } from '../api/recipes'
import { itemIndex, sellInto, type HubBook, type Sale } from './trade'

const EPS = 1e-9

export interface RawSale {
  /** Xomashyoni sotishdan tushum: har ingredient o'zi eng qimmat sotiladigan habda */
  revenue: number
  /** Har ingredientning hammasini xaridorlar oladimi; yo'q bo'lsa — haqiqiy qiymati yuqoriroq */
  complete: boolean
  /** Ishlatilgan hablar (takrorsiz) */
  hubIds: string[]
}

export interface CraftOrSell {
  itemId: number
  /** Inventardan yasalishi mumkin bo'lgan soni */
  max: number
  /** Mahsulot sotiladigan hab: yasab sotish xomashyoni sotishdan eng ko'p ortiq bo'lgani */
  hubId: string
  /** Mahsulot sotuvi; qty ≤ max — xaridorlar shuncha oladi */
  sale: Sale
  /** O'yinda dona bilan sanaladi */
  pieces: boolean
  /** Xuddi shuncha (sale.qty) yasashga ketadigan xomashyoni sotish */
  raw: RawSale
  /** sale.revenue − raw.revenue: musbat — yasash foydali */
  gain: number
}

type Index = { hubId: string; items: ReturnType<typeof itemIndex> }

function sellRaw(recipe: RecipeBookEntry, crafts: number, indexes: Index[]): RawSale {
  let revenue = 0
  let complete = true
  const hubIds: string[] = []
  for (const ing of recipe.ingredients) {
    const amount = crafts * ing.quantity
    let best: { hubId: string; sale: Sale } | null = null
    for (const ix of indexes) {
      const sale = sellInto(ix.items.get(ing.itemId)?.bids ?? [], amount)
      if (sale && (!best || sale.revenue > best.sale.revenue)) best = { hubId: ix.hubId, sale }
    }
    if (!best || best.sale.qty < amount - EPS * Math.max(1, amount)) complete = false
    if (best) {
      revenue += best.sale.revenue
      if (!hubIds.includes(best.hubId)) hubIds.push(best.hubId)
    }
  }
  return { revenue, complete, hubIds }
}

function evaluate(itemId: number, max: number, recipe: RecipeBookEntry, indexes: Index[]): CraftOrSell | null {
  let best: CraftOrSell | null = null
  for (const ix of indexes) {
    const product = ix.items.get(itemId)
    const sale = product ? sellInto(product.bids, max) : null
    if (!product || !sale) continue
    const raw = sellRaw(recipe, sale.qty, indexes)
    const gain = sale.revenue - raw.revenue
    // Teng foydada ko'proq tushum beradigani; u ham teng bo'lsa — ro'yxatda oldin kelgan hab
    if (!best || gain > best.gain || (gain === best.gain && sale.revenue > best.sale.revenue)) {
      best = { itemId, max, hubId: ix.hubId, sale, pieces: product.pieces, raw, gain }
    }
  }
  return best
}

/**
 * Har to'liq yasaladigan item uchun hisob. Natijada: kalit yo'q — hisoblab bo'lmaydi (retsept
 * yoki bozor ma'lumoti yo'q), null — mahsulotga hech bir habda xaridor yo'q.
 */
export function craftOrSellAll(
  craftable: { resultItemId: number; maxCraftable: number }[],
  recipes: RecipeBookEntry[],
  hubs: HubBook[],
): Map<number, CraftOrSell | null> {
  const out = new Map<number, CraftOrSell | null>()
  if (hubs.length === 0) return out
  const recipeOf = new Map(recipes.map((r) => [r.itemId, r]))
  const indexes = hubs.map((h) => ({ hubId: h.id, items: itemIndex(h) }))
  for (const c of craftable) {
    const recipe = recipeOf.get(c.resultItemId)
    if (!recipe || recipe.ingredients.length === 0 || c.maxCraftable <= 0) continue
    out.set(c.resultItemId, evaluate(c.resultItemId, c.maxCraftable, recipe, indexes))
  }
  return out
}

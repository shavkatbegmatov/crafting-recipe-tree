/**
 * Xomashyoni (masalan qazilgan mineralni) o'zini sotish yoki undan biror narsa yasab sotish.
 *
 * Har retsept uchun, xomashyo shu retseptda bevosita ishlatilsa: mahsulot darhol sotiladi (eng
 * qimmat xaridor, bid), qolgan ingredientlar eng arzon yo'l bilan olinadi (bozordan sotib olish —
 * ask — yoki o'zi yasash, craftProfit'dagidek). Natija — xomashyoning 1 birligi shu yo'lda
 * nechaga aylanadi: (mahsulot narxi − qolgan ingredientlar) / xomashyo miqdori. Hammasi bitta
 * habda: hablar orasida tashish hisobga olinmaydi; har mahsulot uchun eng foydali hab tanlanadi.
 * Miqdor va narx bir birlikda: kg itemda kg va ₣/kg, dona itemda dona va ₣/dona.
 */

import type { MarketItemPrice } from '../api/market'
import type { RecipeBookEntry } from '../api/recipes'
import type { CraftItem } from '../api/types'
import { buildProfitItems, computeCosts, normCode, sidePrice } from './craftProfit'
import { amountAtBest } from './itemMarket'
import type { HubBook } from './trade'

export interface ProcessingOption {
  productId: number
  hubId: string
  capturedAt: string | null
  /** 1 birlik mahsulotga ketadigan xomashyo */
  quantity: number
  /** Mahsulotni darhol sotish narxi — 1 birlik mahsulot */
  sell: number
  /** Shu narxdagi xaridorlar hajmi; noma'lum bo'lsa null */
  sellAmount: number | null
  /** Mahsulot o'yinda dona bilan sanaladi */
  pieces: boolean
  /** Qolgan ingredientlar narxi — 1 birlik mahsulot uchun */
  othersCost: number
  /** Xomashyoning 1 birligi shu yo'lda nechaga aylanadi */
  value: number
  /** 1 birlik xomashyoni qayta ishlash vaqti, s: mahsulot va o'zimiz yasaydigan ingredientlar */
  seconds: number
}

/** Habdagi market itemi saytdagi item uchun: o'yin kodi bo'yicha, bo'lmasa backend bog'lagan id bo'yicha. */
function marketLookup(hub: HubBook, gameCodeOf: Map<number, string | null | undefined>) {
  const byCode = new Map(hub.items.map((m) => [normCode(m.code), m]))
  const byId = new Map(hub.items.filter((m) => m.itemId != null).map((m) => [m.itemId as number, m]))
  return (id: number): MarketItemPrice | undefined => {
    const code = gameCodeOf.get(id)
    return (code ? byCode.get(normCode(code)) : undefined) ?? byId.get(id)
  }
}

/**
 * Berilgan har xomashyo uchun qayta ishlash yo'llari — eng foydalisi birinchi. Xomashyo
 * ishlatiladigan, lekin hech bir habda xaridori yoki qolgan ingredientlar narxi topilmagan
 * mahsulotlar ro'yxatga kirmaydi.
 */
export function processingByMaterial(
  items: CraftItem[],
  recipes: RecipeBookEntry[],
  hubs: HubBook[],
  materialIds: readonly number[],
): Map<number, ProcessingOption[]> {
  const out = new Map<number, ProcessingOption[]>(materialIds.map((id) => [id, []]))
  if (hubs.length === 0 || materialIds.length === 0) return out

  const gameCodeOf = new Map(items.map((it) => [it.id, it.gameCode]))
  const priced = hubs.map((h) => {
    const profitItems = buildProfitItems(items, recipes, h.items)
    return {
      hub: h,
      itemById: new Map(profitItems.map((p) => [p.id, p])),
      costs: computeCosts(profitItems, 'ask'),
      market: marketLookup(h, gameCodeOf),
    }
  })

  for (const materialId of materialIds) {
    const options = out.get(materialId)!
    for (const r of recipes) {
      if (r.itemId === materialId) continue
      const quantity = r.ingredients.reduce((s, i) => (i.itemId === materialId ? s + i.quantity : s), 0)
      if (!(quantity > 0)) continue

      let best: ProcessingOption | null = null
      for (const p of priced) {
        const sell = sidePrice(p.itemById.get(r.itemId)?.quote ?? null, 'bid')
        if (sell == null) continue
        let othersCost = 0
        let seconds = r.craftTimeSeconds
        let known = true
        for (const ing of r.ingredients) {
          if (ing.itemId === materialId) continue
          const c = p.costs.get(ing.itemId)
          if (c?.cost == null) {
            known = false
            break
          }
          othersCost += ing.quantity * c.cost
          if (c.source === 'craft') seconds += ing.quantity * c.craftSeconds
        }
        if (!known) continue
        const value = (sell - othersCost) / quantity
        // Teng qiymatda ro'yxatda oldin kelgan hab qoladi
        if (!best || value > best.value) {
          const m = p.market(r.itemId)
          best = {
            productId: r.itemId,
            hubId: p.hub.id,
            capturedAt: p.hub.capturedAt,
            quantity,
            sell,
            sellAmount: m ? amountAtBest(m.bids, sell) : null,
            pieces: m?.pieces ?? false,
            othersCost,
            value,
            seconds: seconds / quantity,
          }
        }
      }
      if (best) options.push(best)
    }
    options.sort((a, b) => b.value - a.value || a.productId - b.productId)
  }
  return out
}

/**
 * Craft rejasining xarid ro'yxati bozorda qancha turadi va qayerdan olish arzon.
 *
 * Narx bitta eng yaxshi order bilan emas, order kitobini yurib hisoblanadi: sotuvchilardan
 * (ask) arzonidan boshlab, kerakli miqdor yig'ilguncha. Eng arzon sotuvchi ko'pincha oz
 * sotadi, shuning uchun katta miqdorning o'rtacha narxi eng yaxshi narxdan yuqori bo'ladi.
 * Miqdor va narx bir birlikda: kg itemda kg va ₣/kg, dona itemda dona va ₣/dona.
 */

import type { MarketItemPrice } from '../api/market'
import { buyFrom, type HubBook, type Purchase } from './trade'

export interface Need {
  itemId: number
  qty: number
}

export interface Offer {
  hubId: string
  purchase: Purchase
}

export interface ItemQuote {
  itemId: number
  qty: number
  /** Eng yaxshi taklif: to'liq olinadiganlarning eng arzoni, bo'lmasa — eng ko'p olinadigani */
  best: Offer | null
  /** Barcha hablardagi takliflar, eng yaxshisi birinchi */
  offers: Offer[]
}

export interface HubBasket {
  hubId: string
  /** Shu habda olinadigan qismning narxi */
  cost: number
  /** Shu habda to'liq olib bo'lmaydigan itemlar (sotuvchi yo'q yoki hajmi yetmaydi) */
  missing: number[]
}

export interface ShoppingCost {
  items: ItemQuote[]
  /** Har item o'zining eng yaxshi habidan */
  mixed: {
    cost: number
    /** Har item to'liq olinadimi */
    complete: boolean
    /** Ishlatilgan hablar (takrorsiz, ro'yxatdagi tartibda) */
    hubIds: string[]
    /** Hech bir habda to'liq olib bo'lmaydigan itemlar */
    short: number[]
  }
  /** Hammasini bitta habdan olish: to'liq hablar arzonidan, keyin kam yetishmaydiganlari */
  baskets: HubBasket[]
}

/** a taklif b dan yaxshiroqmi: to'liq — arzoni; to'liq bo'lmasa — ko'p olinadigani, keyin arzoni. */
function betterOffer(a: Purchase, b: Purchase): boolean {
  if (a.complete !== b.complete) return a.complete
  if (a.complete) return a.cost < b.cost
  if (a.qty !== b.qty) return a.qty > b.qty
  return a.cost < b.cost
}

const byItemId = (hub: HubBook) => {
  const m = new Map<number, MarketItemPrice>()
  for (const it of hub.items) if (it.itemId != null && !m.has(it.itemId)) m.set(it.itemId, it)
  return m
}

export function shoppingCost(needs: Need[], hubs: HubBook[]): ShoppingCost {
  const wanted = needs.filter((n) => n.qty > 0)
  const books = hubs.map((h) => ({ hubId: h.id, items: byItemId(h) }))

  const items: ItemQuote[] = wanted.map((n) => {
    const offers: Offer[] = []
    for (const b of books) {
      const asks = b.items.get(n.itemId)?.asks ?? []
      const purchase = buyFrom(asks, n.qty)
      if (purchase) offers.push({ hubId: b.hubId, purchase })
    }
    // Teng takliflarda hablar tartibi saqlanadi (sort barqaror)
    offers.sort((x, y) => (betterOffer(x.purchase, y.purchase) ? -1 : betterOffer(y.purchase, x.purchase) ? 1 : 0))
    return { itemId: n.itemId, qty: n.qty, best: offers[0] ?? null, offers }
  })

  const hubIds: string[] = []
  let cost = 0
  const short: number[] = []
  for (const q of items) {
    if (q.best) {
      cost += q.best.purchase.cost
      if (!hubIds.includes(q.best.hubId)) hubIds.push(q.best.hubId)
    }
    if (!q.best?.purchase.complete) short.push(q.itemId)
  }

  const baskets: HubBasket[] = books.map((b) => {
    let total = 0
    const missing: number[] = []
    for (const q of items) {
      const offer = q.offers.find((o) => o.hubId === b.hubId)
      if (offer) total += offer.purchase.cost
      if (!offer?.purchase.complete) missing.push(q.itemId)
    }
    return { hubId: b.hubId, cost: total, missing }
  })
  baskets.sort((x, y) => x.missing.length - y.missing.length || x.cost - y.cost)

  return {
    items,
    mixed: { cost, complete: short.length === 0 && items.length > 0, hubIds, short },
    baskets,
  }
}

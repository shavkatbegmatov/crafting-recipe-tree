/**
 * O'yindagi omborlar qiymati: ombordagi har item miqdori × tanlangan habdagi market narxi.
 *
 * Miqdor va narx bir xil birlikda: kg itemda kg va ₣/kg, dona itemda dona va ₣/dona.
 * Sukut bo'yicha xarid narxi (bid) — "hozir sotsangiz qancha olasiz": sotish narxi (ask) bir-ikki
 * bema'ni order bilan juda baland bo'lishi mumkin (masalan, RoadSector 10 000 ₣).
 */

import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketBase, MarketItemPrice } from '../api/market'
import { normCode, sidePrice, type PriceSide } from './craftProfit'

export interface ItemValue {
  /** 1 birlik narxi; habda bu item uchun shu tomonda order bo'lmasa null */
  price: number | null
  value: number | null
  /** ask / bid — katta bo'lsa narx ishonchsiz */
  spread: number | null
}

export interface ValueTotal {
  value: number
  /** Narxi topilgan itemlar soni */
  priced: number
  /** Narxi topilmagan itemlar soni (qiymatga kirmagan) */
  unpriced: number
}

export type PriceIndex = Map<string, MarketItemPrice>

export function priceIndex(market: MarketItemPrice[]): PriceIndex {
  return new Map(market.map((m) => [normCode(m.code), m]))
}

export function itemValue(item: GameStorageItem, index: PriceIndex, side: PriceSide): ItemValue {
  const m = index.get(normCode(item.code))
  const quote = m ? { ask: m.bestAsk, bid: m.bestBid, askVolume: m.askVolumeKg, bidVolume: m.bidVolumeKg } : null
  const price = sidePrice(quote, side)
  const ask = sidePrice(quote, 'ask')
  const bid = sidePrice(quote, 'bid')
  return {
    price,
    value: price != null ? price * item.amountKg : null,
    spread: ask != null && bid != null ? ask / bid : null,
  }
}

export function storageTotal(items: GameStorageItem[], index: PriceIndex, side: PriceSide): ValueTotal {
  let value = 0
  let priced = 0
  let unpriced = 0
  for (const it of items) {
    if (it.amountKg <= 0) continue
    const v = itemValue(it, index, side).value
    if (v == null) unpriced++
    else {
      value += v
      priced++
    }
  }
  return { value, priced, unpriced }
}

/** Barcha omborlar yig'indisi. Bir xil item bir necha omborda bo'lsa, har biri alohida sanaladi. */
export function grandTotal(storages: GameStorage[], index: PriceIndex, side: PriceSide): ValueTotal {
  return storages.reduce<ValueTotal>(
    (acc, s) => {
      const t = storageTotal(s.items, index, side)
      return { value: acc.value + t.value, priced: acc.priced + t.priced, unpriced: acc.unpriced + t.unpriced }
    },
    { value: 0, priced: 0, unpriced: 0 },
  )
}

/**
 * Narx olinadigan hab: tanlangani (hali mavjud bo'lsa), aks holda uy bazasi — agar u market
 * habi bo'lsa, — aks holda narxi eng yangi hab.
 */
export function defaultHub(storages: GameStorage[], bases: MarketBase[], chosen: string | null): string | null {
  if (chosen && bases.some((b) => b.id === chosen)) return chosen
  const home = storages.find((s) => s.home)?.baseId
  if (home && bases.some((b) => b.id === home)) return home
  return bases[0]?.id ?? null
}

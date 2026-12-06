/**
 * O'yindagi omborlar qiymati: ombordagi har item miqdori × tanlangan habdagi market narxi.
 *
 * Miqdor va narx bir xil birlikda: kg itemda kg va ₣/kg, dona itemda dona va ₣/dona.
 * Sukut bo'yicha darhol sotish (bid) — "hozir sotsangiz qancha olasiz": sotish narxi (ask) bir-ikki
 * bema'ni order bilan juda baland bo'lishi mumkin (masalan, RoadSector 10 000 ₣).
 *
 * Darhol sotishda xarid buyurtmalari qimmatidan boshlab, hajmi doirasida yuriladi: eng yaxshi
 * xaridor odatda oz oladi (Марекс'da Carbon Mass: 1,74 ₣ dan atigi 113 kg), qolgani arzonroq
 * buyurtmalarga ketadi, xaridorlar olmaydigan qoldiq esa qiymatga kirmaydi. Buyurtma bilan
 * sotishda (ask) narxni sotuvchi qo'yadi — miqdor × eng arzon sotish narxi.
 */

import type { GameStorage, GameStorageItem } from '../api/gameStorage'
import type { MarketBase, MarketItemPrice } from '../api/market'
import { normCode, sidePrice, type PriceSide } from './craftProfit'
import { sellInto } from './trade'

export interface ItemValue {
  /**
   * 1 birlik narxi: darhol sotishda — sotilgan qismning o'rtacha narxi, buyurtma bilan — eng
   * arzon sotish narxi; habda bu item uchun shu tomonda order bo'lmasa null
   */
  price: number | null
  value: number | null
  /** ask / bid — katta bo'lsa narx ishonchsiz */
  spread: number | null
  /** Xaridorlar olmaydigan qoldiq (darhol sotishda); hammasi sotilsa yoki ask tomonda — 0 */
  unsold: number
}

export interface ValueTotal {
  value: number
  /** Narxi topilgan itemlar soni */
  priced: number
  /** Narxi topilmagan itemlar soni (qiymatga kirmagan) */
  unpriced: number
  /** Xaridorlar to'liq olmaydigan itemlar soni (qoldig'i qiymatga kirmagan) */
  partial: number
}

export type PriceIndex = Map<string, MarketItemPrice>

export function priceIndex(market: MarketItemPrice[]): PriceIndex {
  return new Map(market.map((m) => [normCode(m.code), m]))
}

const EPS = 1e-6

export function itemValue(item: GameStorageItem, index: PriceIndex, side: PriceSide): ItemValue {
  const m = index.get(normCode(item.code))
  const quote = m ? { ask: m.bestAsk, bid: m.bestBid, askVolume: m.askVolumeKg, bidVolume: m.bidVolumeKg } : null
  const best = sidePrice(quote, side)
  const ask = sidePrice(quote, 'ask')
  const bid = sidePrice(quote, 'bid')
  const spread = ask != null && bid != null ? ask / bid : null
  if (best == null) return { price: null, value: null, spread, unsold: 0 }

  // Hajmi ma'lum xarid buyurtmalari bo'lsa — ularni yurib chiqamiz; skrinshotdan olingan
  // snapshotlarda hajm yo'q, u holda eng yaxshi narx bilan (eski hisob)
  const bids = m?.bids ?? []
  if (side === 'bid' && item.amountKg > 0 && bids.some((o) => (o.amountKg ?? 0) > 0)) {
    const sale = sellInto(bids, item.amountKg)
    if (!sale) return { price: null, value: null, spread, unsold: 0 }
    const unsold = item.amountKg - sale.qty
    return { price: sale.revenue / sale.qty, value: sale.revenue, spread, unsold: unsold > EPS ? unsold : 0 }
  }
  return { price: best, value: best * item.amountKg, spread, unsold: 0 }
}

export function storageTotal(items: GameStorageItem[], index: PriceIndex, side: PriceSide): ValueTotal {
  let value = 0
  let priced = 0
  let unpriced = 0
  let partial = 0
  for (const it of items) {
    if (it.amountKg <= 0) continue
    const v = itemValue(it, index, side)
    if (v.value == null) unpriced++
    else {
      value += v.value
      priced++
      if (v.unsold > 0) partial++
    }
  }
  return { value, priced, unpriced, partial }
}

/**
 * Barcha omborlar yig'indisi. Bir xil item bir necha omborda bo'lsa, miqdorlari qo'shilib bir
 * marta sotiladi — o'sha xaridorlarga ikki marta sotib bo'lmaydi. Shuning uchun jami omborlar
 * qiymatlari yig'indisidan kam bo'lishi mumkin.
 */
export function grandTotal(storages: GameStorage[], index: PriceIndex, side: PriceSide): ValueTotal {
  const merged = new Map<string, GameStorageItem>()
  for (const s of storages) {
    for (const it of s.items) {
      if (it.amountKg <= 0) continue
      const key = normCode(it.code)
      const prev = merged.get(key)
      merged.set(key, prev ? { ...prev, amountKg: prev.amountKg + it.amountKg } : it)
    }
  }
  return storageTotal([...merged.values()], index, side)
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

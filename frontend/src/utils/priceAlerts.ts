/**
 * Narx shartlari yordamchilari. Kod kaliti backend'dagi bilan bir xil (PriceAlertService.key):
 * hablarda bir item kodi turlicha yozilishi mumkin ("Carbon Mass" ≡ "CarbonMass").
 */

import type { AlertDirection, AlertSide, PriceAlert } from '../api/priceAlerts'
import type { HubBook } from './trade'

export const alertKey = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Shart bajarilganmi: "yuqori" — narx chegaradan yuqori yoki teng, "past" — past yoki teng. */
export function conditionMet(price: number | null, direction: AlertDirection, threshold: number): boolean {
  if (price == null) return false
  return direction === 'above' ? price >= threshold : price <= threshold
}

/** Tomon bo'yicha sukut yo'nalish: sotishda narx oshishi, xaridda tushishi kutiladi. */
export const defaultDirection = (side: AlertSide): AlertDirection => (side === 'bid' ? 'above' : 'below')

export interface AlertNow {
  /** Shartga eng yaqin joriy narx; hech qaysi habda bu tomonda buyurtma bo'lmasa null */
  price: number | null
  hubId: string | null
  met: boolean
}

/**
 * Shart uchun joriy holat: mos hablar (bitta yoki hammasi) ichidan shartga eng yaqin narx —
 * "yuqori" sharti uchun eng qimmati, "past" uchun eng arzoni.
 */
export function alertNow(hubs: HubBook[], alert: Pick<PriceAlert, 'itemCode' | 'side' | 'direction' | 'threshold' | 'baseId'>): AlertNow {
  const key = alertKey(alert.itemCode)
  let best: number | null = null
  let hubId: string | null = null
  for (const hub of hubs) {
    if (alert.baseId && hub.id !== alert.baseId) continue
    const item = hub.items.find((m) => alertKey(m.code) === key)
    const price = item ? (alert.side === 'bid' ? item.bestBid : item.bestAsk) : null
    if (price == null) continue
    if (best == null || (alert.direction === 'above' ? price > best : price < best)) {
      best = price
      hubId = hub.id
    }
  }
  return { price: best, hubId, met: conditionMet(best, alert.direction, alert.threshold) }
}

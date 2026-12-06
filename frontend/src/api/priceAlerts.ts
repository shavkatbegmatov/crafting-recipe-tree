import client from './client'

export type AlertSide = 'bid' | 'ask'
export type AlertDirection = 'above' | 'below'

/** Narx sharti: bajarilsa bildirishnoma keladi (recorder yangi snapshot yuborganda tekshiriladi). */
export interface PriceAlert {
  id: number
  itemCode: string
  /** bid — xaridorlar narxi (sotish), ask — sotuvchilar narxi (xarid) */
  side: AlertSide
  direction: AlertDirection
  threshold: number
  /** Bitta hab; null — istalgan hab */
  baseId: string | null
  /** Shart bajarilib xabar yuborilgan; narx qaytguncha qayta yuborilmaydi */
  triggered: boolean
  lastTriggeredAt: string | null
  lastPrice: number | null
  createdAt: string
}

export interface PriceAlertRequest {
  itemCode: string
  side: AlertSide
  direction: AlertDirection
  threshold: number
  baseId: string | null
}

export async function fetchPriceAlerts(): Promise<PriceAlert[]> {
  const { data } = await client.get('/price-alerts')
  return data
}

export async function createPriceAlert(req: PriceAlertRequest): Promise<PriceAlert> {
  const { data } = await client.post('/price-alerts', req)
  return data
}

export async function deletePriceAlert(id: number): Promise<void> {
  await client.delete(`/price-alerts/${id}`)
}

/** PRICE_ALERT bildirishnomasining params JSON'i. */
export interface PriceAlertParams {
  code: string
  side: AlertSide
  direction: AlertDirection
  threshold: number
  price: number
  baseId: string
  hub: string | null
  /** Saytdagi item (o'yin kodi katalogda topilsa) */
  itemId?: number
  name?: string | null
  nameUz?: string | null
  nameEn?: string | null
  nameUzCyr?: string | null
}

export function parsePriceAlertParams(raw: string | null | undefined): PriceAlertParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    return p && typeof p.code === 'string' && typeof p.price === 'number' ? (p as PriceAlertParams) : null
  } catch {
    return null
  }
}

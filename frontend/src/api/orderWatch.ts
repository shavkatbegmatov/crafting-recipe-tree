import client from './client'

/** O'yindagi orderlarimni kuzatish sozlamasi (har foydalanuvchida bitta). */
export interface OrderWatch {
  /** Nik kiritilgan */
  enabled: boolean
  /** O'yindagi nik; kiritilmagan bo'lsa null */
  nick: string | null
  /** Raqobat haqida bildirishnoma (saytda va Telegram'da) yuborilsinmi */
  alerts: boolean
}

export const ORDER_WATCH_OFF: OrderWatch = { enabled: false, nick: null, alerts: false }

export async function fetchOrderWatch(): Promise<OrderWatch> {
  const { data } = await client.get('/order-watch')
  return data
}

export async function saveOrderWatch(nick: string, alerts: boolean): Promise<OrderWatch> {
  const { data } = await client.put('/order-watch', { nick, alerts })
  return data
}

export async function deleteOrderWatch(): Promise<void> {
  await client.delete('/order-watch')
}

/** ORDER_UNDERCUT bildirishnomasidagi bitta order. */
export interface OrderUndercut {
  code: string
  side: 'ask' | 'bid'
  myPrice: number
  rivalPrice: number
  itemId?: number
  name?: string | null
  nameUz?: string | null
  nameEn?: string | null
  nameUzCyr?: string | null
}

/** ORDER_UNDERCUT params JSON'i: hab, o'zib ketilgan orderlar soni va birinchilari. */
export interface OrderUndercutParams {
  baseId: string
  hub: string | null
  count: number
  orders: OrderUndercut[]
}

export function parseOrderUndercutParams(raw: string | null | undefined): OrderUndercutParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || !Array.isArray(p.orders)) return null
    const orders = (p.orders as OrderUndercut[]).filter(
      (o) => o && typeof o.code === 'string' && typeof o.myPrice === 'number' && typeof o.rivalPrice === 'number',
    )
    if (orders.length === 0) return null
    return { ...p, orders, count: typeof p.count === 'number' ? p.count : orders.length } as OrderUndercutParams
  } catch {
    return null
  }
}

/** ORDER_FILLED bildirishnomasidagi bitta bajarilgan order. */
export interface OrderFill {
  code: string
  side: 'ask' | 'bid'
  filledQty: number
  remainingQty?: number
  price: number
  total: number
  pieces?: boolean
  complete?: boolean
  exact?: boolean
  itemId?: number
  name?: string | null
  nameUz?: string | null
  nameEn?: string | null
  nameUzCyr?: string | null
}

/** ORDER_FILLED params JSON'i: hab va bajarilgan orderlar ro'yxati. */
export interface OrderFilledParams {
  baseId?: string
  hub: string | null
  count: number
  fills: OrderFill[]
  cashback?: number
  balance?: number
}

export function parseOrderFilledParams(raw: string | null | undefined): OrderFilledParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || !Array.isArray(p.fills)) return null
    const fills = (p.fills as OrderFill[]).filter(
      (f) => f && typeof f.code === 'string' && typeof f.filledQty === 'number' && typeof f.total === 'number',
    )
    if (fills.length === 0) return null
    return { ...p, fills, count: typeof p.count === 'number' ? p.count : fills.length } as OrderFilledParams
  } catch {
    return null
  }
}

/** WALLET_INCOME bildirishnomasidagi ehtimoliy mos order. */
export interface WalletIncomeMatch {
  code: string
  baseId?: string
  hub?: string | null
  itemId?: number
  name?: string | null
  nameUz?: string | null
  nameEn?: string | null
  nameUzCyr?: string | null
}

/** WALLET_INCOME params JSON'i: balans o'sishi, joriy balans va ehtimoliy orderlar. */
export interface WalletIncomeParams {
  delta: number
  balance: number
  prevBalance?: number
  matches: WalletIncomeMatch[]
}

export function parseWalletIncomeParams(raw: string | null | undefined): WalletIncomeParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || typeof p.delta !== 'number' || typeof p.balance !== 'number' || p.delta <= 0) return null
    const matches = Array.isArray(p.matches)
      ? (p.matches as WalletIncomeMatch[]).filter((m) => m && typeof m.code === 'string')
      : []
    return { delta: p.delta, balance: p.balance, prevBalance: p.prevBalance, matches }
  } catch {
    return null
  }
}

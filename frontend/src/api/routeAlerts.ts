import client from './client'

/** Foydali yo'llar haqida bildirishnoma sozlamasi (har foydalanuvchida bitta). */
export interface RouteAlert {
  enabled: boolean
  /** Yo'l foydasi shundan kam bo'lmasa xabar beriladi, ₣; o'chiq bo'lsa null */
  minProfit: number | null
}

export async function fetchRouteAlert(): Promise<RouteAlert> {
  const { data } = await client.get('/route-alerts')
  return data
}

export async function saveRouteAlert(minProfit: number): Promise<RouteAlert> {
  const { data } = await client.put('/route-alerts', { minProfit })
  return data
}

export async function deleteRouteAlert(): Promise<void> {
  await client.delete('/route-alerts')
}

/** ROUTE_ALERT bildirishnomasidagi bitta yo'l. */
export interface RouteAlertRoute {
  code: string
  from: string
  fromName?: string | null
  to: string
  toName?: string | null
  profit: number
  qty?: number
  itemId?: number
  name?: string | null
  nameUz?: string | null
  nameEn?: string | null
  nameUzCyr?: string | null
}

/** ROUTE_ALERT bildirishnomasining params JSON'i: snapshot habi, yangi yo'llar soni va eng foydalilari. */
export interface RouteAlertParams {
  baseId: string
  hub: string | null
  count: number
  routes: RouteAlertRoute[]
}

export function parseRouteAlertParams(raw: string | null | undefined): RouteAlertParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || !Array.isArray(p.routes)) return null
    const routes = (p.routes as RouteAlertRoute[]).filter(
      (r) => r && typeof r.code === 'string' && typeof r.profit === 'number',
    )
    if (routes.length === 0) return null
    return { ...p, routes, count: typeof p.count === 'number' ? p.count : routes.length } as RouteAlertParams
  } catch {
    return null
  }
}

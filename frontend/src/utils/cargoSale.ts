import type { BotCargoItem } from '../api/map'
import type { MarketOrder } from '../api/market'
import { isMineral } from './botMining'
import { normCode } from './craftProfit'
import { hubLabel, sellInto, type HubBook } from './trade'

/** Botning butun yukini bitta habda sotish. */
export interface CargoHubSale {
  hubId: string
  hubName: string
  capturedAt: string | null
  /** Shu habdagi xaridorlar yuk uchun beradigan pul, ₣ */
  revenue: number
  /** Shu habda xaridor topilmaydigan qismi, kg (dona itemlar kirmaydi — vazni noma'lum) */
  unsoldKg: number
}

export type CargoSeller = (cargo: readonly BotCargoItem[]) => CargoHubSale[]

/**
 * Yukni har habda birdan sotish tushumi, ko'pidan. `botCargoValue` har mineralni o'zi eng qimmat turadigan
 * habda sotadi — bunga bir nechta reys kerak; bot esa yukni bitta habga olib boradi. Hech narsa olmaydigan
 * hablar ro'yxatga kirmaydi.
 */
export function cargoSeller(hubs: readonly HubBook[]): CargoSeller {
  // Vazni ma'lum itemlar: minerallar va bozorda kg bilan sotiladiganlar
  const kgCodes = new Set(hubs.flatMap((h) => h.items.filter((m) => !m.pieces).map((m) => normCode(m.code))))
  const books = hubs.map((h) => {
    const bids = new Map<string, MarketOrder[]>()
    for (const m of h.items) {
      if (!m.bids.length) continue
      const key = normCode(m.code)
      bids.set(key, [...(bids.get(key) ?? []), ...m.bids])
    }
    return { hub: h, bids }
  })
  return (cargo) => books
    .map(({ hub, bids }) => {
      let revenue = 0
      let unsoldKg = 0
      for (const c of cargo) {
        if (!(c.amount > 0)) continue
        const key = normCode(c.code)
        const sale = sellInto(bids.get(key) ?? [], c.amount)
        revenue += sale?.revenue ?? 0
        if (isMineral(c.code) || kgCodes.has(key)) unsoldKg += c.amount - (sale?.qty ?? 0)
      }
      return { hubId: hub.id, hubName: hubLabel(hub), capturedAt: hub.capturedAt, revenue, unsoldKg }
    })
    .filter((s) => s.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue)
}

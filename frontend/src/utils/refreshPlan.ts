import { normCode } from './craftProfit'
import { isStale, type HubBook, type StorageSale, type TradeRoute } from './trade'

/** Narxini yangilash kerak bo'lgan baza: eski narxli hab yoki ombor bor, lekin bozor narxi olinmagan baza. */
export interface RefreshTarget {
  id: string
  name: string | null
  /** Narx oxirgi marta olingan vaqt; bozor narxi hech olinmagan bo'lsa null */
  capturedAt: string | null
  /** Bozor narxi umuman yo'q (faqat ombori ma'lum) */
  noMarket: boolean
  /** Shu habning eski narxiga tayanadigan foydali yo'llar soni */
  routes: number
  /**
   * Har item bo'yicha shu hab qatnashgan eng foydali yo'l foydasi yig'indisi. Bir item turli
   * yo'llarda bir xil sotuvchi va xaridorlarni ishlatadi — shuning uchun item bo'yicha eng kattasi.
   */
  atStake: number
  /** Eng foydali yo'l */
  best: TradeRoute | null
  /** Shu bazadagi omboringizdagi itemlar soni */
  storageItems: number
  /** Ombordagini ma'lum narxlar bo'yicha eng yaxshi habda sotish tushumi */
  storageValue: number
}

/**
 * Qayerga borib bozorni ochish kerak: narxi {@link isStale} eski hablar — ularning eski narxiga
 * tayanadigan yo'llar foydasi bo'yicha; keyin bozor narxi olinmagan, lekin omboringiz bor
 * bazalar — ombor qiymati bo'yicha. Yo'l ham, ombor ham bo'lmagan eski hablar kirmaydi.
 *
 * @param routes barcha hablar orasidagi yo'llar ({@code tradeRoutes(hubs)}, "faqat yangilari"siz)
 */
export function refreshPlan(
  hubs: HubBook[],
  routes: TradeRoute[],
  sales: StorageSale[],
  now = Date.now(),
): RefreshTarget[] {
  const storage = new Map<string, { name: string | null; items: number; value: number }>()
  for (const s of sales) {
    const e = storage.get(s.baseId) ?? { name: s.baseName, items: 0, value: 0 }
    e.items++
    e.value += s.options[0]?.sale.revenue ?? 0
    storage.set(s.baseId, e)
  }

  const stale: RefreshTarget[] = []
  for (const hub of hubs) {
    if (!isStale(hub.capturedAt, now)) continue
    const touching = routes.filter((r) => r.from === hub.id || r.to === hub.id)
    const perItem = new Map<string, number>()
    let best: TradeRoute | null = null
    for (const r of touching) {
      const key = normCode(r.code)
      perItem.set(key, Math.max(perItem.get(key) ?? 0, r.profit))
      if (!best || r.profit > best.profit) best = r
    }
    const st = storage.get(hub.id)
    if (touching.length === 0 && !st) continue
    stale.push({
      id: hub.id,
      name: hub.name,
      capturedAt: hub.capturedAt,
      noMarket: false,
      routes: touching.length,
      atStake: [...perItem.values()].reduce((a, b) => a + b, 0),
      best,
      storageItems: st?.items ?? 0,
      storageValue: st?.value ?? 0,
    })
  }
  stale.sort((a, b) => b.atStake - a.atStake || b.storageValue - a.storageValue)

  const known = new Set(hubs.map((h) => h.id))
  const missing: RefreshTarget[] = [...storage.entries()]
    .filter(([id]) => !known.has(id))
    .map(([id, st]) => ({
      id,
      name: st.name,
      capturedAt: null,
      noMarket: true,
      routes: 0,
      atStake: 0,
      best: null,
      storageItems: st.items,
      storageValue: st.value,
    }))
    .sort((a, b) => b.storageValue - a.storageValue)

  return [...stale, ...missing]
}

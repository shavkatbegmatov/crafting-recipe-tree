import type { Contract } from '../api/contracts'
import type { GameStorage } from '../api/gameStorage'
import type { InventoryEntry } from '../api/inventory'
import { remainingOf } from './contracts'
import { roundQty } from './decimal'
import { shoppingCost } from './shoppingCost'
import type { HubBook } from './trade'

export interface StockSource {
  baseName: string
  qty: number
}

export interface StockEntry {
  total: number
  sources: StockSource[]
}

export interface RequirementEval {
  itemId: number
  left: number
  inStock: number
  covered: number
  shortfall: number
  sources: StockSource[]
  remainingCost: number | null
  remainingComplete: boolean
  remainingHubId: string | null
  missingCost: number | null
  missingComplete: boolean
  missingHubId: string | null
}

export interface ContractEconomics {
  requirements: Map<number, RequirementEval>
  remainingItems: number
  coveredItems: number
  readyFromStock: boolean
  hasAnyCovered: boolean
  hasPartialDelivery: boolean
  totalCost: number | null
  totalComplete: boolean
  remainingCost: number | null
  remainingComplete: boolean
  missingCost: number | null
  missingComplete: boolean
  netProfit: number | null
  profitPct: number | null
  stockHubs: string[]
}

/**
 * O'yindagi barcha bazalar omborlaridan (bo'lmasa — foydalanuvchi inventaridan) har item
 * bo'yicha mavjud jami zaxira va qaysi bazada qanchaligini yig'adi.
 */
export function buildStockMap(
  storages: readonly GameStorage[] | undefined,
  inventory: readonly InventoryEntry[] | undefined,
): Map<number, StockEntry> {
  const map = new Map<number, StockEntry>()
  if (storages && storages.length > 0) {
    for (const s of storages) {
      const baseName = s.baseName || `#${s.baseId.slice(-6)}`
      for (const it of s.items) {
        if (it.itemId == null || it.amountKg <= 0) continue
        const cur = map.get(it.itemId)
        if (!cur) {
          map.set(it.itemId, { total: it.amountKg, sources: [{ baseName, qty: it.amountKg }] })
        } else {
          cur.total = roundQty(cur.total + it.amountKg)
          const existing = cur.sources.find((src) => src.baseName === baseName)
          if (existing) existing.qty = roundQty(existing.qty + it.amountKg)
          else cur.sources.push({ baseName, qty: it.amountKg })
        }
      }
    }
    for (const entry of map.values()) {
      entry.sources.sort((a, b) => b.qty - a.qty)
    }
    return map
  }
  if (inventory && inventory.length > 0) {
    for (const e of inventory) {
      if (e.quantity <= 0) continue
      const cur = map.get(e.itemId)
      if (!cur) map.set(e.itemId, { total: e.quantity, sources: [] })
      else cur.total = roundQty(cur.total + e.quantity)
    }
  }
  return map
}

/** Kalkulyator uchun: kontrakt qoldig'idan ombordagi zaxirani ayirib, yetishmayotgan qismi. */
export function toMissingCalculatorItems(
  c: Pick<Contract, 'requirements'>,
  stock: Map<number, StockEntry>,
): { id: number; quantity: number }[] {
  return c.requirements
    .map((r) => {
      const left = remainingOf(r)
      const inStock = stock.get(r.itemId)?.total ?? 0
      const shortfall = Math.max(0, roundQty(left - inStock))
      return { id: r.itemId, quantity: shortfall }
    })
    .filter((it) => it.quantity > 0)
}

/**
 * Kontraktning ombor qoplami, bozor xarid qiymati (order kitobi chuqurligi bo'yicha)
 * va mukofotga nisbatan sof foydasini hisoblaydi.
 */
export function evaluateContract(
  contract: Pick<Contract, 'requirements' | 'reward'>,
  stock: Map<number, StockEntry>,
  hubs: HubBook[],
): ContractEconomics {
  const allNeeds: { itemId: number; qty: number }[] = []
  const remNeeds: { itemId: number; qty: number }[] = []
  const missNeeds: { itemId: number; qty: number }[] = []
  const reqEvals = new Map<number, RequirementEval>()
  const stockHubSet = new Set<string>()

  let remainingItems = 0
  let coveredItems = 0
  let hasAnyCovered = false
  let hasPartialDelivery = false

  for (const r of contract.requirements) {
    if (r.deliveredQuantity > 0) hasPartialDelivery = true
    allNeeds.push({ itemId: r.itemId, qty: r.requiredQuantity })

    const left = remainingOf(r)
    const entry = stock.get(r.itemId)
    const inStock = entry?.total ?? 0
    const covered = Math.min(left, inStock)
    const shortfall = Math.max(0, roundQty(left - inStock))
    const sources = entry?.sources ?? []

    if (left > 0) {
      remainingItems++
      remNeeds.push({ itemId: r.itemId, qty: left })
      if (covered > 0) {
        hasAnyCovered = true
        for (const s of sources) stockHubSet.add(s.baseName)
      }
      if (shortfall === 0) coveredItems++
      if (shortfall > 0) missNeeds.push({ itemId: r.itemId, qty: shortfall })
    }

    reqEvals.set(r.itemId, {
      itemId: r.itemId,
      left,
      inStock,
      covered,
      shortfall,
      sources,
      remainingCost: null,
      remainingComplete: false,
      remainingHubId: null,
      missingCost: null,
      missingComplete: false,
      missingHubId: null,
    })
  }

  const allQuote = shoppingCost(allNeeds, hubs)
  const remQuote = shoppingCost(remNeeds, hubs)
  const missQuote = shoppingCost(missNeeds, hubs)

  for (const q of remQuote.items) {
    const ev = reqEvals.get(q.itemId)
    if (ev && q.best) {
      ev.remainingCost = q.best.purchase.cost
      ev.remainingComplete = q.best.purchase.complete
      ev.remainingHubId = q.best.hubId
    }
  }
  for (const q of missQuote.items) {
    const ev = reqEvals.get(q.itemId)
    if (ev && q.best) {
      ev.missingCost = q.best.purchase.cost
      ev.missingComplete = q.best.purchase.complete
      ev.missingHubId = q.best.hubId
    }
  }

  const totalCost = allQuote.mixed.cost > 0 ? allQuote.mixed.cost : null
  const totalComplete = allQuote.mixed.complete
  const remainingCost = remNeeds.length === 0 ? 0 : remQuote.mixed.cost > 0 ? remQuote.mixed.cost : null
  const remainingComplete = remNeeds.length === 0 ? true : remQuote.mixed.complete
  const missingCost = missNeeds.length === 0 ? 0 : missQuote.mixed.cost > 0 ? missQuote.mixed.cost : null
  const missingComplete = missNeeds.length === 0 ? true : missQuote.mixed.complete

  const netProfit = contract.reward != null && totalComplete && totalCost != null ? contract.reward - totalCost : null
  const profitPct = netProfit != null && totalCost != null && totalCost > 0 ? (netProfit / totalCost) * 100 : null

  return {
    requirements: reqEvals,
    remainingItems,
    coveredItems,
    readyFromStock: remainingItems > 0 && coveredItems === remainingItems,
    hasAnyCovered,
    hasPartialDelivery,
    totalCost,
    totalComplete,
    remainingCost,
    remainingComplete,
    missingCost,
    missingComplete,
    netProfit,
    profitPct,
    stockHubs: [...stockHubSet],
  }
}

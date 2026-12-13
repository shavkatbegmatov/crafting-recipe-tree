/**
 * Hablarni solishtirish: har habning umumiy ko'rsatkichlari va item × hab narx matritsasi
 * (oxirgi snapshotlar bo'yicha). Narxlar bir birlikda: kg itemda ₣/kg, dona itemda ₣/dona.
 */

import type { MarketItemPrice } from '../api/market'
import { normCode } from './craftProfit'
import { isStale, type HubBook } from './trade'

export interface HubSummary {
  id: string
  name: string | null
  capturedAt: string | null
  stale: boolean
  /** Narxi bor itemlar */
  items: number
  /** Sotuvchisi bor itemlar (shu yerda sotib olish mumkin) */
  sellers: number
  /** Xaridori bor itemlar (shu yerda sotish mumkin) */
  buyers: number
  /** Eng yaxshi xaridori NPC bo'lgan itemlar */
  npcBuyers: number
  /** Shu habda sotib olish eng arzon bo'lgan itemlar — kamida 2 habda sotuvchi bo'lsa */
  cheapest: number
  /** Shu habda sotish eng qimmat bo'lgan itemlar — kamida 2 habda xaridor bo'lsa */
  dearest: number
  /** (ask − bid) / bid, % — ikkala tomoni bor itemlar medianasi: kichik bo'lsa bozor jonli */
  medianSpread: number | null
}

export interface MatrixCell {
  hubId: string
  item: MarketItemPrice
  ask: number | null
  bid: number | null
  askVolume: number | null
  bidVolume: number | null
  /** Eng yaxshi bid NPC'niki (tranzitlarda odatda shunday) */
  npcBid: boolean
}

export interface HubPrice {
  hubId: string
  price: number
}

export interface MatrixRow {
  /** Kod belgilarsiz ("Carbon Mass" ≡ "CarbonMass") */
  key: string
  /** Nom va rasm uchun vakil — saytdagi itemga mos kelgani afzal */
  item: MarketItemPrice
  cells: Map<string, MatrixCell>
  /** Eng arzon sotib olish (ask) va eng qimmat sotish (bid) — qaysi habda */
  minAsk: HubPrice | null
  maxBid: HubPrice | null
  /** (maxBid − minAsk) / minAsk, %: musbat — bir habda olib, boshqasida darhol sotish foydali */
  gap: number | null
  /** Narx bergan hablar soni */
  hubs: number
}

const npcBest = (it: MarketItemPrice): boolean => {
  let best: { price: number; npc: boolean } | null = null
  for (const o of it.bids) if (!best || o.price > best.price) best = o
  return best?.npc ?? false
}

const hasPrice = (it: MarketItemPrice) => it.bestAsk != null || it.bestBid != null

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

/** Item × hab narx matritsasi; har hab bir itemni bir marta beradi (birinchi uchragani). */
export function priceMatrix(hubs: readonly HubBook[]): MatrixRow[] {
  const rows = new Map<string, MatrixRow>()
  for (const h of hubs) {
    for (const it of h.items) {
      if (!hasPrice(it)) continue
      const key = normCode(it.code)
      let row = rows.get(key)
      if (!row) {
        row = { key, item: it, cells: new Map(), minAsk: null, maxBid: null, gap: null, hubs: 0 }
        rows.set(key, row)
      }
      if (row.cells.has(h.id)) continue
      if (row.item.itemId == null && it.itemId != null) row.item = it
      row.cells.set(h.id, {
        hubId: h.id,
        item: it,
        ask: it.bestAsk,
        bid: it.bestBid,
        askVolume: it.askVolumeKg,
        bidVolume: it.bidVolumeKg,
        npcBid: npcBest(it),
      })
    }
  }
  for (const row of rows.values()) {
    row.hubs = row.cells.size
    for (const c of row.cells.values()) {
      if (c.ask != null && (!row.minAsk || c.ask < row.minAsk.price)) row.minAsk = { hubId: c.hubId, price: c.ask }
      if (c.bid != null && (!row.maxBid || c.bid > row.maxBid.price)) row.maxBid = { hubId: c.hubId, price: c.bid }
    }
    if (row.minAsk && row.maxBid && row.minAsk.price > 0) {
      row.gap = ((row.maxBid.price - row.minAsk.price) / row.minAsk.price) * 100
    }
  }
  return [...rows.values()]
}

/** Har habning umumiy ko'rsatkichlari (hablar tartibi saqlanadi). */
export function hubSummaries(hubs: readonly HubBook[], now = Date.now()): HubSummary[] {
  const matrix = priceMatrix(hubs)
  const cheapest = new Map<string, number>()
  const dearest = new Map<string, number>()
  for (const row of matrix) {
    const cells = [...row.cells.values()]
    const asks = cells.filter((c) => c.ask != null)
    const bids = cells.filter((c) => c.bid != null)
    // Bir xil narx bir nechta habda bo'lsa — hammasiga hisoblanadi
    if (asks.length >= 2 && row.minAsk) {
      for (const c of asks) if (c.ask === row.minAsk.price) cheapest.set(c.hubId, (cheapest.get(c.hubId) ?? 0) + 1)
    }
    if (bids.length >= 2 && row.maxBid) {
      for (const c of bids) if (c.bid === row.maxBid.price) dearest.set(c.hubId, (dearest.get(c.hubId) ?? 0) + 1)
    }
  }
  return hubs.map((h) => {
    const priced = h.items.filter(hasPrice)
    const spreads = priced
      .filter((it) => it.bestAsk != null && it.bestBid != null && it.bestBid > 0)
      .map((it) => ((it.bestAsk! - it.bestBid!) / it.bestBid!) * 100)
    return {
      id: h.id,
      name: h.name,
      capturedAt: h.capturedAt,
      stale: isStale(h.capturedAt, now),
      items: priced.length,
      sellers: priced.filter((it) => it.bestAsk != null).length,
      buyers: priced.filter((it) => it.bestBid != null).length,
      npcBuyers: priced.filter((it) => it.bestBid != null && npcBest(it)).length,
      cheapest: cheapest.get(h.id) ?? 0,
      dearest: dearest.get(h.id) ?? 0,
      medianSpread: median(spreads),
    }
  })
}

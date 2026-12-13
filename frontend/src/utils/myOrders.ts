import type { MarketItemPrice, MarketOrder } from '../api/market'
import type { HubBook } from './trade'

/**
 * O'yindagi orderlarim: hablarning oxirgi order kitoblaridan nik bo'yicha topiladi (backend
 * {@code OrderStanding} bilan bir xil). Har item va tomon uchun mening eng yaxshi narxim va
 * boshqalarning (NPC ham) eng yaxshisi: sotishda arzonroq, olishda qimmatroq bo'lsa — o'zib
 * ketilgan.
 */

export type Side = 'ask' | 'bid'
export type Status = 'undercut' | 'tied' | 'best'

export interface MyOrder {
  hubId: string
  capturedAt: string | null
  item: MarketItemPrice
  side: Side
  /** Mening eng yaxshi narxim: sotishda eng arzoni, olishda eng qimmati */
  myPrice: number
  /** Shu tomondagi orderlarim jami miqdori (kg yoki dona) */
  myAmount: number
  /** Orderlarim soni (bir item bir necha narxda qo'yilgan bo'lishi mumkin) */
  myCount: number
  /** Boshqalarning eng yaxshi narxi; raqib bo'lmasa null */
  rivalPrice: number | null
  rivalOwner: string | null
  rivalNpc: boolean
  /** Raqib narxi meningkidan qanchaga yaxshi, % (o'zib ketilmagan bo'lsa ≤ 0) */
  gapPct: number | null
  /** Shu narxdan yaxshiroq qo'yilgan boshqalarning hajmi — navbatda oldimda turgani */
  aheadAmount: number
  status: Status
}

const EPS = 1e-9

/** Nik solishtirish: bo'shliqlarsiz, katta-kichik harf farqsiz. */
export function isMine(owner: string | null | undefined, nick: string): boolean {
  const n = nick.trim().toLowerCase()
  return !!owner && n !== '' && owner.trim().toLowerCase() === n
}

const better = (side: Side, a: number, b: number) => (side === 'ask' ? a < b - EPS : a > b + EPS)

function standing(hub: HubBook, item: MarketItemPrice, side: Side, orders: MarketOrder[], nick: string): MyOrder | null {
  let mine: number | null = null
  let amount = 0
  let count = 0
  let rival: MarketOrder | null = null
  for (const o of orders) {
    if (!(o.price > 0)) continue
    if (isMine(o.owner, nick)) {
      amount += o.amountKg ?? 0
      count++
      if (mine == null || better(side, o.price, mine)) mine = o.price
    } else if (!rival || better(side, o.price, rival.price)) {
      rival = o
    }
  }
  if (mine == null) return null
  const myPrice = mine
  const aheadAmount = orders
    .filter((o) => o.price > 0 && !isMine(o.owner, nick) && better(side, o.price, myPrice))
    .reduce((s, o) => s + (o.amountKg ?? 0), 0)
  const rivalPrice = rival?.price ?? null
  const status: Status = rivalPrice == null || better(side, myPrice, rivalPrice)
    ? 'best'
    : better(side, rivalPrice, myPrice) ? 'undercut' : 'tied'
  const gapPct = rivalPrice == null
    ? null
    : (side === 'ask' ? (myPrice - rivalPrice) / myPrice : (rivalPrice - myPrice) / myPrice) * 100
  return {
    hubId: hub.id,
    capturedAt: hub.capturedAt,
    item,
    side,
    myPrice,
    myAmount: amount,
    myCount: count,
    rivalPrice,
    rivalOwner: rival?.owner ?? null,
    rivalNpc: !!rival?.npc,
    gapPct,
    aheadAmount,
    status,
  }
}

const STATUS_ORDER: Record<Status, number> = { undercut: 0, tied: 1, best: 2 }

/** Barcha hablardagi orderlarim: avval o'zib ketilganlari (farq katta — birinchi), keyin teng, keyin eng yaxshilari. */
export function myOrders(hubs: readonly HubBook[], nick: string): MyOrder[] {
  if (!nick.trim()) return []
  const out: MyOrder[] = []
  for (const hub of hubs) {
    for (const item of hub.items) {
      const ask = standing(hub, item, 'ask', item.asks ?? [], nick)
      if (ask) out.push(ask)
      const bid = standing(hub, item, 'bid', item.bids ?? [], nick)
      if (bid) out.push(bid)
    }
  }
  return out.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (b.gapPct ?? -Infinity) - (a.gapPct ?? -Infinity))
}

/** Kitoblardagi o'yinchilar niklari (NPC emas) — nik maydoniga taklif sifatida, alifbo tartibida. */
export function ownerNames(hubs: readonly HubBook[]): string[] {
  const names = new Map<string, string>()
  for (const hub of hubs) {
    for (const item of hub.items) {
      for (const o of [...(item.asks ?? []), ...(item.bids ?? [])]) {
        const name = o.owner?.trim()
        if (!o.npc && name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name)
      }
    }
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b))
}

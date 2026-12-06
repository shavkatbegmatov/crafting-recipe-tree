import client from './client'

/** O'yindagi hab (market joylashgan baza). */
export interface MarketBase {
  id: string
  name: string | null
  snapshotCount: number
  lastCapturedAt: string | null
}

export interface MarketOrder {
  price: number
  amountKg: number | null
  owner: string | null
  npc: boolean
}

/**
 * Oxirgi snapshotdagi bitta item. `code` — o'yindagi kod (masalan "MeteoricIron").
 * O'yin kodi saytdagi itemga mos kelsa `itemId`, `name*`, `imageUrl` to'ldiriladi.
 */
export interface MarketItemPrice {
  code: string
  index: number | null
  itemId: number | null
  name: string | null
  nameUz: string | null
  nameEn: string | null
  nameUzCyr: string | null
  imageUrl: string | null
  bestAsk: number | null
  bestBid: number | null
  /** Hajm: kg, dona itemda ({@link pieces}) — dona. */
  askVolumeKg: number | null
  bidVolumeKg: number | null
  /** O'yinda dona bilan sanaladi (bloklar, modullar): narx ₣/dona, miqdor dona. */
  pieces: boolean
  /** ~24 soat oldingi narx (tarix qisqa bo'lsa — oynadagi eng birinchisi). */
  prevAsk: number | null
  prevBid: number | null
  asks: MarketOrder[]
  bids: MarketOrder[]
}

export interface MarketLatest {
  base: MarketBase
  snapshotId: number | null
  capturedAt: string | null
  source: 'capture' | 'screenshot' | null
  items: MarketItemPrice[]
}

export interface MarketPricePoint {
  capturedAt: string
  source: 'capture' | 'screenshot'
  bestAsk: number | null
  bestBid: number | null
  askVolumeKg: number | null
  bidVolumeKg: number | null
}

export interface MarketToken {
  id: number
  name: string
  prefix: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

export async function fetchMarketBases(): Promise<MarketBase[]> {
  const { data } = await client.get('/market/bases')
  return data
}

export async function fetchMarketLatest(base: string): Promise<MarketLatest> {
  const { data } = await client.get('/market/latest', { params: { base } })
  return data
}

export async function fetchMarketHistory(base: string, item: string, days: number): Promise<MarketPricePoint[]> {
  const { data } = await client.get('/market/history', { params: { base, item, days } })
  return data
}

export async function fetchMarketTokens(): Promise<MarketToken[]> {
  const { data } = await client.get('/admin/market/tokens')
  return data
}

/** Yangi token — `token` qiymati faqat shu javobda bir marta keladi. */
export async function createMarketToken(name: string): Promise<{ meta: MarketToken; token: string }> {
  const { data } = await client.post('/admin/market/tokens', { name })
  return data
}

export async function revokeMarketToken(id: number): Promise<void> {
  await client.delete(`/admin/market/tokens/${id}`)
}

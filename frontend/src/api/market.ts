import client from './client'
import type { RecorderHealth } from './recorderHealth'

/** O'yindagi hab (market joylashgan baza). */
export interface MarketBase {
  id: string
  name: string | null
  snapshotCount: number
  /** Narx oxirgi marta o'zgargan (oxirgi snapshot) vaqti. */
  lastCapturedAt: string | null
  /** Market oxirgi marta kuzatilgan vaqt — narx o'zgarmagan bo'lsa ham (eski backend'da yo'q). */
  lastSeenAt?: string | null
}

/** `/topic/market` orqali keladigan jonli xabar (narxlarning o'zi kelmaydi). */
export interface MarketLiveUpdate {
  baseId: string
  /** `snapshot` — yangi narxlar yozildi; `seen` — narx o'zgarmagan, market hali ochiq */
  kind: 'snapshot' | 'seen'
  capturedAt: string | null
  seenAt: string | null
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
  /** Shu narxlar oxirgi marta tasdiqlangan vaqt (`capturedAt` yoki undan keyin). */
  seenAt?: string | null
  source: 'capture' | 'screenshot' | null
  items: MarketItemPrice[]
}

/**
 * Habning davrdagi snapshotlari (vaqt shkalasi). Har biri `[id, unix ms, items, changed, screenshot,
 * volumes]`: `changed` — oldingi snapshotga nisbatan eng yaxshi narxi o'zgargan yoki yangi paydo
 * bo'lgan itemlar soni, `screenshot` — 1: skrinshotdan, `volumes` — narxi o'sha, faqat order'lar
 * hajmi o'zgargan itemlar soni. Vaqt bo'yicha o'sib boradi.
 */
export interface MarketTimeline {
  baseId: string
  from: string
  /** Davrda bundan ko'p snapshot bor — eng yangilari berildi. */
  truncated: boolean
  snapshots: [number, number, number, number, number, number?][]
}

export interface MarketPricePoint {
  capturedAt: string
  source: 'capture' | 'screenshot'
  bestAsk: number | null
  bestBid: number | null
  askVolumeKg: number | null
  bidVolumeKg: number | null
}

/**
 * Itemning davrdagi odatiy narxi va savdo faolligi (bitta habda). Narxlar vaqt bo'yicha
 * og'irlikli: snapshotdagi narx keyingi snapshotgacha amal qilgan deb hisoblanadi.
 */
export interface MarketItemStats {
  code: string
  /** Item bozorda kuzatilgan vaqt, soat */
  hours: number
  snapshots: number
  /** Odatiy narx — og'irlikli mediana; low/high — 10- va 90-persentil (chetki narxlarsiz) */
  typicalAsk: number | null
  lowAsk: number | null
  highAsk: number | null
  typicalBid: number | null
  lowBid: number | null
  highBid: number | null
  /** Eng yaxshi narx yoki hajm o'zgargan holatlar soni — savdo faolligi */
  askMoves: number
  bidMoves: number
  /**
   * Snapshotlarda ko'rilgan eng past/yuqori narx — og'irliksiz: kamdan-kam kuzatiladigan
   * hablarda (tranzitlar) narx tashriflar orasida qanchalik o'zgarganini ko'rsatadi
   */
  seenLowAsk: number | null
  seenHighAsk: number | null
  seenLowBid: number | null
  seenHighBid: number | null
  /** Item bor birinchi va oxirgi snapshot orasidagi vaqt, soat */
  seenHours: number
}

export interface MarketHubStats {
  baseId: string
  from: string
  /** Davrda narxlar ma'lum bo'lgan vaqt, soat */
  hours: number
  snapshots: number
  items: MarketItemStats[]
}

export interface MarketToken {
  id: number
  name: string
  prefix: string
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
  /** Shu token bilan ishlayotgan recorder holati (heartbeat); null — hali xabar bermagan */
  health?: RecorderHealth | null
}

export async function fetchMarketBases(): Promise<MarketBase[]> {
  const { data } = await client.get('/market/bases')
  return data
}

export async function fetchMarketLatest(base: string): Promise<MarketLatest> {
  const { data } = await client.get('/market/latest', { params: { base } })
  return data
}

export async function fetchMarketTimeline(base: string, days: number): Promise<MarketTimeline> {
  const { data } = await client.get('/market/snapshots', { params: { base, days } })
  return data
}

/** O'tgan snapshot — `/latest` bilan bir xil ko'rinishda (`seenAt` faqat eng oxirgisida). */
export async function fetchMarketSnapshot(id: number): Promise<MarketLatest> {
  const { data } = await client.get(`/market/snapshots/${id}`)
  return data
}

export async function fetchMarketHistory(base: string, item: string, days: number): Promise<MarketPricePoint[]> {
  const { data } = await client.get('/market/history', { params: { base, item, days } })
  return data
}

/** Barcha hablar: so'nggi `days` kundagi odatiy narxlar va savdo faolligi. */
export async function fetchMarketStats(days: number): Promise<MarketHubStats[]> {
  const { data } = await client.get('/market/stats', { params: { days } })
  return data
}

export async function fetchMarketTokens(): Promise<MarketToken[]> {
  const { data } = await client.get('/market/tokens')
  return data
}

/** Yangi token — `token` qiymati faqat shu javobda bir marta keladi. Recorder huquqi bo'lmasa — 403. */
export async function createMarketToken(name: string): Promise<{ meta: MarketToken; token: string }> {
  const { data } = await client.post('/market/tokens', { name })
  return data
}

export async function revokeMarketToken(id: number): Promise<void> {
  await client.delete(`/market/tokens/${id}`)
}

/** Admin uchun: market ma'lumotini yuboradigan (yoki ruxsati bor) foydalanuvchi va faolligi. */
export interface MarketRecorder {
  userId: number
  username: string
  displayName: string | null
  role: string
  enabled: boolean
  /** Admin bergan ruxsat (adminlarda rol orqali doim bor) */
  marketRecorder: boolean
  /** Hozir token yaratib, ma'lumot yubora oladimi */
  canRecord: boolean
  activeTokens: number
  lastTokenUsedAt: string | null
  /** Oxirgi `days` kundagi snapshotlar */
  snapshots: number
  lastSnapshotAt: string | null
  hubs: string[]
}

export async function fetchMarketRecorders(days = 7): Promise<MarketRecorder[]> {
  const { data } = await client.get('/admin/market/recorders', { params: { days } })
  return data
}

/** Recorder papkasi ZIP'i — CI frontend image'iga qo'shadi (lokal dev'da bo'lmaydi). */
export const RECORDER_ZIP_URL = '/downloads/erz-market-recorder.zip'

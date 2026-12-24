import client from './client'

/**
 * Xaritaning umumiy ko'rinishi. Har chunk — `[x, y, dominant, explored, rocks]`:
 * chunk koordinatasi, eng ko'p jins kodi, bo'sh joy (tunnel, g'or) ulushi (%) va turgan jinslar bit
 * maskasi (bit = kod - 15).
 */
export interface MapOverview {
  chunkSize: number
  updatedAt: string | null
  chunks: [number, number, number, number, number][]
}

/** Bitta chunk hujayralari (base64): `terrain` — orqa qatlam (tunnel tubi), `visible` — old qatlam. */
export interface MapChunkRaw {
  x: number
  y: number
  terrain: string
  visible: string
  capturedAt: string
}

export async function fetchMapOverview(): Promise<MapOverview> {
  const { data } = await client.get('/market/map/overview')
  return data
}

/**
 * Chunk koordinatalarida, chegaralar kiradi; hudud 400 chunk'dan oshmasin. `at` (unix ms) —
 * o'sha paytdagi holat (tarix), bo'lmasa — hozirgi.
 */
export async function fetchMapChunks(
  x0: number, y0: number, x1: number, y1: number, at?: number | null,
): Promise<MapChunkRaw[]> {
  const params = at == null ? { x0, y0, x1, y1 } : { x0, y0, x1, y1, at }
  const { data } = await client.get('/market/map/chunks', { params })
  return data
}

/** Butun ruda bloklari: `[x, y, w, h, ko'rilgan vaqt (unix ms)]`, boshlang'ich nuqtaga eng yaqin 400 tasi. */
export interface OreBlocks {
  total: number
  blocks: [number, number, number, number, number][]
}

/** Hudud chegarasi chunk'larda (ikkala uchi ham kiradi); berilmasa — butun xarita. */
export async function fetchOreBlocks(
  rock: number, shape: string, x: number, y: number,
  area?: { x0: number; y0: number; x1: number; y1: number } | null,
): Promise<OreBlocks> {
  const { data } = await client.get('/market/map/blocks', { params: { rock, shape, x, y, ...area } })
  return data
}

/** Chunk versiyasi: `[unix ms, cx, cy, dominant, explored, rocks]`. */
export type MapVersion = [number, number, number, number, number, number]

/**
 * Xarita tarixi: `base` — davr boshidagi holat (har chunk'ning `from`gacha oxirgi versiyasi),
 * `changes` — davr ichidagi o'zgarishlar, vaqt bo'yicha o'sib boradi.
 */
export interface MapHistory {
  /** Tarix yozila boshlagan payt: undan oldin xarita eng erta ma'lum holatida. */
  since: string
  from: string
  to: string
  /** O'zgarishlar juda ko'p — eng yangilari qolgan, `from` kechroqqa surilgan. */
  truncated: boolean
  base: MapVersion[]
  changes: MapVersion[]
}

/** So'nggi `hours` soatdagi xarita tarixi (1..720). */
export async function fetchMapHistory(hours: number): Promise<MapHistory> {
  const { data } = await client.get('/market/map/history', { params: { hours } })
  return data
}

/** Yo'l nuqtasi: `[unix ms, x, y, seg]` — x, y dunyo hujayrasi; `seg = 1` — yangi bo'lak boshi. */
export type BotTrackPoint = [number, number, number, number]

export type BotStatus = 'docked' | 'mining' | 'moving' | 'idle'

export interface BotCargoItem {
  code: string
  amount: number
}

/** Qazish seansidagi mineral (o'yindagi «Добыча» paneli). */
export interface BotExtractionItem {
  code: string
  /** Seans boshidan beri olingan, kg (dona itemda dona). */
  amount: number
  /** Hozirgi tezlik — so'nggi daqiqadagi o'sish, soatiga; 0 — seansda avvalroq olingan. */
  rate: number
  /** Olinmay qolgani yoki null. */
  missed?: number | null
}

/** Joriy qazish seansi: vaqtlar — unix ms (recorder soati). */
export interface BotExtraction {
  startedAt: number
  at: number
  items: BotExtractionItem[]
}

export interface BotTelemetry {
  cargoKg?: number | null
  cargo?: BotCargoItem[] | null
  /** `cargo` trumdagi hamma narsami; false — faqat bir qismi ma'lum, null — recorder buni bilmaydi (eski). */
  cargoFull?: boolean | null
  energy?: number | null
  hull?: number | null
  baseId?: string | null
  baseName?: string | null
  hasProgram?: boolean | null
  queueLen?: number | null
  status?: BotStatus | null
  activeAt?: number | null
  extraction?: BotExtraction | null
}

export interface MapBot {
  id: string
  name: string | null
  lastSeenAt: string | null
  lastX: number | null
  lastY: number | null
  /** Vaqt bo'yicha o'sib boradi; ko'p bo'lsa server siyraklashtiradi. */
  points: BotTrackPoint[]
  telemetry?: BotTelemetry | null
}

export interface MapBots {
  /** Yo'l shu vaqtdan beri. */
  from: string
  bots: MapBot[]
}

/**
 * Botning hozirgi joyi — `/user/queue/map-bots` orqali real vaqtda keladi (recorder har ~1 s
 * yuboradi). `t` — kuzatilgan vaqt (unix ms), `points` — oradagi burilish nuqtalari.
 */
export interface MapBotLive {
  id: string
  name: string | null
  t: number
  x: number
  y: number
  points?: BotTrackPoint[]
  telemetry?: BotTelemetry | null
}

export interface MapBotsLiveMessage {
  bots: MapBotLive[]
}

/** Mening botlarim: oxirgi joyi va so'nggi `hours` soatdagi yo'li (1..720). */
export async function fetchMapBots(hours: number): Promise<MapBots> {
  const { data } = await client.get('/market/map/bots', { params: { hours } })
  return data
}

/** Bot moduli ta'siri: `drill` — ehtimol, `body` va `items` (ekstraktorlar) — miqdor ko'paytmasi. */
export interface MiningBot {
  id: string
  drill: number
  body: number
  drillCode: string | null
  bodyCode: string | null
  items: { code: string; mult: number }[]
}

/** Mening qazish ko'paytmalarim (recorder o'yindan o'qiydi); hali kelmagan bo'lsa `capturedAt` — `null`. */
export interface MiningProfile {
  capturedAt: string | null
  skills: { code: string; level: number; mult: number }[]
  bots: MiningBot[]
}

export async function fetchMiningProfile(): Promise<MiningProfile> {
  const { data } = await client.get('/market/map/mining')
  return data
}

/** MAP_DEPOSIT_ALERT bildirishnomasi parametrlari. */
export interface MapDepositAlertParams {
  trigger: 'bot' | 'chunk'
  botId?: string
  botName?: string | null
  rockKey: string
  rockCode?: number
  x: number
  y: number
  satellite?: string | null
  cells?: number
  /** Protofluid o'rnida paydo bo'lishi kutiladigan jinslar (`map.cell.*` kalitlari). */
  likely?: string[]
}

export function parseMapDepositAlertParams(raw: string | null | undefined): MapDepositAlertParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || typeof p.rockKey !== 'string' || typeof p.x !== 'number' || typeof p.y !== 'number') return null
    return {
      trigger: p.trigger === 'bot' ? 'bot' : 'chunk',
      botId: typeof p.botId === 'string' ? p.botId : undefined,
      botName: typeof p.botName === 'string' ? p.botName : null,
      rockKey: p.rockKey,
      rockCode: typeof p.rockCode === 'number' ? p.rockCode : undefined,
      x: p.x,
      y: p.y,
      satellite: typeof p.satellite === 'string' && p.satellite ? p.satellite : null,
      cells: typeof p.cells === 'number' ? p.cells : undefined,
      likely: Array.isArray(p.likely) ? p.likely.filter((k: unknown): k is string => typeof k === 'string') : undefined,
    }
  } catch {
    return null
  }
}

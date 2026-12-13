import type { BotTrackPoint, MapBot, MapBotLive } from '../api/map'
import { CHUNK } from './mapCells'
import type { ChunkBounds } from './mapView'

/** Ko'rsatiladigan davrlar (soat): 1 soat, 6 soat, 24 soat, 7 kun. */
export const BOT_PERIODS = [1, 6, 24, 168] as const
export const DEFAULT_BOT_PERIOD = 24

/**
 * Bot ranglari — xaritadagi jinslar ustida ajralib turadigan yorqin ranglar (chiziq qora hoshiya
 * bilan chiziladi). Rang botning ro'yxatdagi o'rniga bog'liq, yashirilgan botlar boshqalarini
 * qayta bo'yamaydi.
 */
export const BOT_COLORS = [
  '#ff3d8b', '#00e5ff', '#ffe600', '#ffffff', '#b388ff', '#76ff03', '#ff9100', '#ff5252',
] as const

export function botColor(index: number): string {
  return BOT_COLORS[((index % BOT_COLORS.length) + BOT_COLORS.length) % BOT_COLORS.length]
}

export function parseBotPeriod(v: string | null): number {
  const n = Number(v)
  return (BOT_PERIODS as readonly number[]).includes(n) ? n : DEFAULT_BOT_PERIOD
}

/** Bot nomi; nomi kelmagan bo'lsa — id boshi. */
export function botLabel(bot: Pick<MapBot, 'id' | 'name'>): string {
  return bot.name?.trim() || `Bot ${bot.id.slice(0, 8)}`
}

/** Botning hozirgi joyi: server bergan oxirgi joy, bo'lmasa — yo'lning oxirgi nuqtasi. */
export function botPosition(bot: MapBot): [number, number] | null {
  if (bot.lastX != null && bot.lastY != null) return [bot.lastX, bot.lastY]
  const p = bot.points[bot.points.length - 1]
  return p ? [p[1], p[2]] : null
}

/** Bot atrofidagi hudud (chunk'larda) — "botga o'tish" uchun. */
export function botFocus(pos: [number, number], radius = 2): ChunkBounds {
  const cx = Math.floor(pos[0] / CHUNK)
  const cy = Math.floor(pos[1] / CHUNK)
  return { x0: cx - radius, y0: cy - radius, x1: cx + radius, y1: cy + radius }
}

/** Yo'l bo'laklari: `seg = 1` (va birinchi nuqta) yangi bo'lak boshlaydi. */
export function trackSegments(points: readonly BotTrackPoint[]): BotTrackPoint[][] {
  const out: BotTrackPoint[][] = []
  for (const p of points) {
    if (p[3] === 1 || out.length === 0) out.push([p])
    else out[out.length - 1].push(p)
  }
  return out
}

// --- real vaqt -------------------------------------------------------------

/** Bot shundan yangi ko'rilgan bo'lsa — "jonli" (recorder har ~2 s yuboradi, turgan bot — har 20 s). */
export const LIVE_MS = 60_000
/** Bot tezligi ~8–17 hujayra/s; undan tezroq "yurish" — sakrash (yangi bo'lak). */
const MAX_SPEED = 20
const JUMP_SLACK = 2
/** Sahifa ochiq turganda yig'iladigan jonli nuqtalar chegarasi (bitta bot uchun). */
export const LIVE_TRAIL_MAX = 3000

export function isBotLive(lastSeenAt: string | null, now = Date.now()): boolean {
  return !!lastSeenAt && now - Date.parse(lastSeenAt) <= LIVE_MS
}

/** Ikki nuqta orasida bot yetib bora olmaydi — sakrash (yoki uzoq tanaffusdan keyin boshqa joy). */
function isJump(a: BotTrackPoint, b: readonly [number, number, number, ...number[]]): boolean {
  const dt = Math.max(0, (b[0] - a[0]) / 1000)
  return Math.max(Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) > MAX_SPEED * dt + JUMP_SLACK
}

/** Botning jonli holati: oxirgi joy va sahifa ochilgandan beri kelgan nuqtalar. */
export interface LiveBotState {
  name: string | null
  t: number
  x: number
  y: number
  trail: BotTrackPoint[]
}

/**
 * Jonli xabarni holatga qo'shish (yangi Map qaytaradi). Eski (kechikib kelgan) joy e'tiborsiz;
 * joy o'zgarmagan bo'lsa nuqta qo'shilmaydi, faqat vaqt yangilanadi.
 */
export function applyLive(
  prev: ReadonlyMap<string, LiveBotState>,
  bots: readonly MapBotLive[],
): Map<string, LiveBotState> {
  const next = new Map(prev)
  for (const b of bots) {
    const cur = next.get(b.id)
    if (cur && b.t < cur.t) continue
    const trail = cur ? cur.trail : []
    const last = trail[trail.length - 1]
    let nextTrail = trail
    if (!last || last[1] !== b.x || last[2] !== b.y) {
      const p: BotTrackPoint = [b.t, b.x, b.y, !last || isJump(last, [b.t, b.x, b.y]) ? 1 : 0]
      nextTrail = [...trail, p]
      if (nextTrail.length > LIVE_TRAIL_MAX) nextTrail = nextTrail.slice(nextTrail.length - LIVE_TRAIL_MAX)
    }
    next.set(b.id, { name: b.name ?? cur?.name ?? null, t: b.t, x: b.x, y: b.y, trail: nextTrail })
  }
  return next
}

/**
 * Bazadagi yo'l + jonli davomi. Bazadagi yo'l ~1 daqiqa kechikib keladi — undan keyingi jonli
 * nuqtalar qo'shiladi; bot yetib bora olmaydigan joyda bo'lsa — yangi bo'lak.
 */
export function mergeLiveTrack(points: readonly BotTrackPoint[], live: readonly BotTrackPoint[]): BotTrackPoint[] {
  const last = points[points.length - 1]
  const tail = last ? live.filter((p) => p[0] > last[0]) : live
  if (tail.length === 0) return points as BotTrackPoint[]
  const first = tail[0]
  const joined: BotTrackPoint = [first[0], first[1], first[2], !last || isJump(last, first) ? 1 : 0]
  return [...points, joined, ...tail.slice(1)]
}

/** Jonli joy bazadagidan yangi bo'lsa — joy, vaqt va yo'l davomi undan. */
export function withLive<T extends { pos: [number, number] | null; lastSeenAt: string | null; points: BotTrackPoint[] }>(
  bot: T,
  live: LiveBotState | undefined,
): T {
  if (!live) return bot
  const seen = bot.lastSeenAt ? Date.parse(bot.lastSeenAt) : -Infinity
  const points = mergeLiveTrack(bot.points, live.trail)
  if (live.t <= seen) return points === bot.points ? bot : { ...bot, points }
  return { ...bot, points, pos: [live.x, live.y], lastSeenAt: new Date(live.t).toISOString() }
}

/** Harakat yo'nalishi (radian; 0 — o'ngga, π/2 — pastga) oxirgi ikki farqli nuqtadan; noma'lum — null. */
export function botHeading(points: readonly BotTrackPoint[], pos: readonly [number, number] | null): number | null {
  if (!pos) return null
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i]
    if (p[1] !== pos[0] || p[2] !== pos[1]) return Math.atan2(pos[1] - p[2], pos[0] - p[1])
    if (p[3] === 1) break
  }
  return null
}

/** O'yindagidek koordinata: "6 689 : 25 409". */
export function formatCoord(x: number, y: number): string {
  const g = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${g(x)} : ${g(y)}`
}

/** Eskiroq yo'l xiraroq: davr boshida 0.3, hozir 1. */
export function trackAlpha(t: number, from: number, to: number): number {
  if (to <= from) return 1
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)))
  return 0.3 + 0.7 * k
}

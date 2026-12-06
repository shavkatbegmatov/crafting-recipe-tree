import type { BotTrackPoint, MapBot } from '../api/map'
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

/** Eskiroq yo'l xiraroq: davr boshida 0.3, hozir 1. */
export function trackAlpha(t: number, from: number, to: number): number {
  if (to <= from) return 1
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)))
  return 0.3 + 0.7 * k
}

import type { BotCargoItem, BotTelemetry, BotTrackPoint, MapBot, MapBotLive } from '../api/map'
import { CHUNK } from './mapCells'
import type { ChunkBounds } from './mapView'
import type { SaleRevenue } from './miningValue'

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

/** Bot shundan yangi ko'rilgan bo'lsa — "jonli" (recorder har ~1 s yuboradi, turgan bot — har 20 s). */
export const LIVE_MS = 60_000
/** Bot tezligi ~8–17 hujayra/s (tez reaktivlar ~25–30); tarmoq kechikishi bilan birga sakrash chegarasi. */
const MAX_SPEED = 35
const JUMP_SLACK = 30
const GAP_MS = 60_000
/** Sahifa ochiq turganda yig'iladigan jonli nuqtalar chegarasi (bitta bot uchun). */
export const LIVE_TRAIL_MAX = 3000

/**
 * Energiya shundan kam qolsa — bot energiyasiz (backend'dagi `BotTelemetryDto.OUT_OF_ENERGY` bilan bir xil):
 * navbatdagi qadamga yetmaydigan bir necha birlik qoldiq bilan qotib qoladi, aniq 0 bo'lishi shart emas.
 */
export const OUT_OF_ENERGY = 100

export function outOfEnergy(tel: { energy?: number | null } | null | undefined): boolean {
  return tel?.energy != null && tel.energy <= OUT_OF_ENERGY
}

export function isBotLive(lastSeenAt: string | null, now = Date.now()): boolean {
  return !!lastSeenAt && now - Date.parse(lastSeenAt) <= LIVE_MS
}

/** Ikki nuqta orasida bot yetib bora olmaydi — sakrash (yoki uzoq tanaffusdan keyin boshqa joy). */
function isJump(a: BotTrackPoint, b: readonly [number, number, number, ...number[]]): boolean {
  const dtMs = b[0] - a[0]
  if (dtMs > GAP_MS) return true
  const dt = Math.max(0, dtMs / 1000)
  return Math.max(Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) > MAX_SPEED * dt + JUMP_SLACK
}

/** Botning jonli holati: oxirgi joy, telemetriya va sahifa ochilgandan beri kelgan nuqtalar. */
export interface LiveBotState {
  name: string | null
  t: number
  x: number
  y: number
  trail: BotTrackPoint[]
  telemetry?: BotTelemetry | null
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
    let nextTrail = trail
    const incoming: BotTrackPoint[] = Array.isArray(b.points) && b.points.length > 0
      ? [...b.points].sort((a, c) => a[0] - c[0])
      : [[b.t, b.x, b.y, 0]]
    const lastIn = incoming[incoming.length - 1]
    if (lastIn && (lastIn[1] !== b.x || lastIn[2] !== b.y) && b.t >= lastIn[0]) {
      incoming.push([b.t > lastIn[0] ? b.t : lastIn[0] + 1, b.x, b.y, 0])
    }
    for (const p of incoming) {
      const last = nextTrail[nextTrail.length - 1]
      if (last && p[0] <= last[0]) continue
      if (!last || last[1] !== p[1] || last[2] !== p[2] || p[3] === 1) {
        const seg = !last || p[3] === 1 || isJump(last, p) ? 1 : 0
        if (nextTrail === trail) nextTrail = [...trail]
        nextTrail.push([p[0], p[1], p[2], seg])
      }
    }
    if (nextTrail.length > LIVE_TRAIL_MAX) nextTrail = nextTrail.slice(nextTrail.length - LIVE_TRAIL_MAX)
    next.set(b.id, {
      name: b.name ?? cur?.name ?? null,
      t: b.t,
      x: b.x,
      y: b.y,
      trail: nextTrail,
      telemetry: b.telemetry !== undefined ? b.telemetry : (cur?.telemetry ?? null),
    })
  }
  return next
}

/**
 * Bazadagi yo'l + jonli davomi. Bazadagi yo'l ~30 s kechikib keladi — undan keyingi jonli
 * nuqtalar qo'shiladi; bot yetib bora olmaydigan joyda bo'lsa yoki seg=1 kelsa — yangi bo'lak.
 */
export function mergeLiveTrack(points: readonly BotTrackPoint[], live: readonly BotTrackPoint[]): BotTrackPoint[] {
  const last = points[points.length - 1]
  const tail = last ? live.filter((p) => p[0] > last[0]) : live
  if (tail.length === 0) return points as BotTrackPoint[]
  const out = [...points]
  for (const p of tail) {
    const prev = out[out.length - 1]
    out.push([p[0], p[1], p[2], !prev || p[3] === 1 || isJump(prev, p) ? 1 : 0])
  }
  return out
}

/**
 * Jonli animatsiya marshruti: avvalgi nuqtadan hozirgi nuqtagacha oraliq burilishlarni saqlaydi.
 * `cutTime` — pastki qatlamda chizilishi kerak bo'lgan oxirgi nuqta vaqti (qolganini ustki qatlam chizadi).
 */
export function buildAnimPath(
  prevTo: readonly [number, number],
  curPos: readonly [number, number],
  points: readonly BotTrackPoint[],
  to: readonly [number, number],
): { path: [number, number][]; cutTime: number | null } {
  const start: [number, number] = [curPos[0], curPos[1]]
  const last = points[points.length - 1]
  if (last && last[1] === to[0] && last[2] === to[1] && last[3] !== 1) {
    const minIdx = Math.max(0, points.length - 64)
    for (let i = points.length - 2; i >= minIdx; i--) {
      if (points[i + 1][3] === 1) break
      if (points[i][1] === prevTo[0] && points[i][2] === prevTo[1]) {
        const tail = points.slice(i + 1).map((p): [number, number] => [p[1], p[2]])
        return { path: [start, ...tail], cutTime: points[i][0] }
      }
    }
    if (points.length >= 2) {
      return { path: [start, [to[0], to[1]]], cutTime: points[points.length - 2][0] }
    }
  }
  return { path: [start, [to[0], to[1]]], cutTime: null }
}

/** Siniq chiziq bo'ylab `k` (0..1) ulushdagi holat, chizilgan dum va harakat yo'nalishi. */
export function polylineAt(
  path: readonly [number, number][],
  k: number,
): { pos: [number, number]; drawn: [number, number][]; heading: number | null } {
  if (path.length === 0) return { pos: [0, 0], drawn: [], heading: null }
  if (path.length === 1) return { pos: [path[0][0], path[0][1]], drawn: [[path[0][0], path[0][1]]], heading: null }

  let total = 0
  const lens: number[] = []
  let lastHeading: number | null = null
  for (let i = 0; i < path.length - 1; i++) {
    const dx = path[i + 1][0] - path[i][0]
    const dy = path[i + 1][1] - path[i][1]
    const len = Math.hypot(dx, dy)
    lens.push(len)
    total += len
    if (len > 0) lastHeading = Math.atan2(dy, dx)
  }

  const clamped = Math.min(1, Math.max(0, k))
  if (total === 0 || clamped >= 1) {
    const end = path[path.length - 1]
    return { pos: [end[0], end[1]], drawn: path.map(([x, y]) => [x, y]), heading: lastHeading }
  }
  if (clamped <= 0) {
    let firstHeading: number | null = lastHeading
    for (let i = 0; i < lens.length; i++) {
      if (lens[i] > 0) {
        firstHeading = Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0])
        break
      }
    }
    return { pos: [path[0][0], path[0][1]], drawn: [[path[0][0], path[0][1]]], heading: firstHeading }
  }

  let rem = clamped * total
  const drawn: [number, number][] = [[path[0][0], path[0][1]]]
  for (let i = 0; i < lens.length; i++) {
    const len = lens[i]
    const a = path[i]
    const b = path[i + 1]
    if (len > 0 && rem <= len) {
      const f = rem / len
      const pos: [number, number] = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
      drawn.push(pos)
      return { pos, drawn, heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
    }
    rem -= len
    drawn.push([b[0], b[1]])
  }
  const end = path[path.length - 1]
  return { pos: [end[0], end[1]], drawn, heading: lastHeading }
}

/** Jonli joy bazadagidan yangi bo'lsa — joy, vaqt, telemetriya va yo'l davomi undan. */
export function withLive<T extends {
  pos: [number, number] | null
  lastSeenAt: string | null
  points: BotTrackPoint[]
  telemetry?: BotTelemetry | null
}>(
  bot: T,
  live: LiveBotState | undefined,
): T {
  if (!live) return bot
  const seen = bot.lastSeenAt ? Date.parse(bot.lastSeenAt) : -Infinity
  const points = mergeLiveTrack(bot.points, live.trail)
  const telemetry = live.telemetry ?? bot.telemetry
  if (live.t <= seen) {
    return points === bot.points && telemetry === bot.telemetry
      ? bot
      : { ...bot, points, ...(telemetry !== undefined ? { telemetry } : {}) }
  }
  return {
    ...bot,
    points,
    pos: [live.x, live.y],
    lastSeenAt: new Date(live.t).toISOString(),
    ...(telemetry !== undefined ? { telemetry } : {}),
  }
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

/** Bot idle (zZz) holatida bo'lsa — necha daqiqa harakatsiz turgani, aks holda null. */
export function botIdleMinutes(telemetry: BotTelemetry | null | undefined, now: number): number | null {
  if (!telemetry || telemetry.status !== 'idle' || telemetry.activeAt == null) return null
  return Math.max(0, Math.floor((now - telemetry.activeAt) / 60_000))
}

/** Trum vazni, kg: katta sonlarda butun, kichiklarda 1 kasr. */
export function formatBotCargo(kg: number, locale: string): string {
  const digits = Math.abs(kg) >= 100 ? 0 : 1
  return kg.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/**
 * Bot trumidagi yukni hozir xaridorlarga sotish tushumi, ₣ — har mineral o'zi eng qimmat turadigan habda;
 * xaridori yo'q qismi hisobga kirmaydi. Bitta habda sotish — `cargoSeller` (`utils/cargoSale.ts`).
 */
export function botCargoValue(
  cargo: readonly BotCargoItem[] | null | undefined,
  sale: SaleRevenue,
): number | null {
  if (!cargo || cargo.length === 0) return null
  let sum = 0
  let anyPriced = false
  for (const item of cargo) {
    const revenue = item.amount > 0 ? sale(item.code, item.amount) : null
    if (revenue != null) {
      sum += revenue
      anyPriced = true
    }
  }
  return anyPriced ? sum : null
}

/** Eskiroq yo'l xiraroq: davr boshida 0.3, hozir 1. */
export function trackAlpha(t: number, from: number, to: number): number {
  if (to <= from) return 1
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)))
  return 0.3 + 0.7 * k
}

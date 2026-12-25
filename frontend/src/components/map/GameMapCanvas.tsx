import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize, Minimize2, Minus, Plus, Scan, ZoomIn } from 'lucide-react'
import type { BotTelemetry, BotTrackPoint, MapOverview, MiningProfile } from '../../api/map'
import { useMapTiles } from '../../hooks/useMap'
import type { MapChunkCells, MapTile, TileRequest } from '../../hooks/useMap'
import {
  BACKGROUND, CHUNK, EMPTY, cellFlags, cellKey, codesMask, isSolid, isSpace, knownCell, overviewColor, paintChunk, rgbCss,
} from '../../utils/mapCells'
import type { MapMode } from '../../utils/mapCells'
import { botMining, formatMiningDuration, formatMiningRate, miningElapsed } from '../../utils/botMining'
import { blockDrops, rockBlockAt, rockDepositInfo } from '../../utils/mapDepositInfo'
import { satelliteAtCell } from '../../utils/mapSatellites'
import { miningBotFor } from '../../utils/miningBreakdown'
import type { SaleRevenue } from '../../utils/miningValue'
import { PROTOFLUID, protofluidForecast } from '../../utils/protofluid'
import { hasMark, loadMarks, saveMarks, toggleMark } from '../../utils/mapMarks'
import type { CellRect, MapMark } from '../../utils/mapMarks'
import {
  botHeading, botIdleMinutes, buildAnimPath, formatBotCargo, formatCoord, isBotLive, outOfEnergy, polylineAt, trackAlpha,
  trackSegments,
} from '../../utils/mapBots'
import { humanizeCode, intlLocale, relativeTime } from '../../utils/market'
import {
  DETAIL_SCALE, TILE, fitBounds, fitView, nearLevel, occupiedTiles, scaleBar, screenToWorld, visibleTiles, zoomAt,
} from '../../utils/mapView'
import type { ChunkBounds, MapView } from '../../utils/mapView'
import Spinner from '../ui/Spinner'
import MapCellMenu from './MapCellMenu'
import type { CellMenuInfo, CellMenuMining } from './MapCellMenu'

/** Xaritada chiziladigan bot: yo'li (vaqt bo'yicha), hozirgi joyi va telemetriyasi. */
export interface CanvasBot {
  id: string
  label: string
  color: string
  points: BotTrackPoint[]
  pos: [number, number] | null
  lastSeenAt: string | null
  telemetry?: BotTelemetry | null
}

interface Props {
  overview: MapOverview
  mode: MapMode
  highlight: ReadonlySet<number>
  /** URL'dan kelgan boshlang'ich ko'rinish; bo'lmasa — `home` (yoki butun xarita) sig'adi. */
  initialView: MapView | null
  /** Boshlang'ich hudud — eng katta chunk'lar guruhi. */
  home: ChunkBounds | null
  /** Shu hududga o'tish; `seq` o'zgarganda bajariladi. */
  focus: { bounds: ChunkBounds; seq: number } | null
  onViewChange: (v: MapView) => void
  bots?: readonly CanvasBot[]
  /** Yo'l davri boshi (ms) — eskiroq qismi xiraroq chiziladi. */
  trackFrom?: number
  /** Hudud nomlari (yo'ldoshlar) — hudud chegarasining yuqori chap burchagi ustida yoziladi. */
  areaLabels?: readonly AreaLabel[]
  /**
   * Tarix rejimi: tile'ning ko'rsatiladigan versiyasi (unix ms) yoki `null` — hozirgi holat.
   * Berilmasa — hamma tile hozirgi holatda.
   */
  tileAt?: (tx: number, ty: number) => number | null
  /** Yo'l shaffofligi shu paytga nisbatan (tarixda — ko'rsatilayotgan payt); bo'lmasa — hozir. */
  trackTo?: number
  /** Tarix rejimi belgisi — kanvas ustida (chap yuqorida), sahifa joyidan siljimaydi. */
  historyBadge?: ReactNode
  /** Holat belgisi (real vaqt, kuzatish) — chap yuqorida. */
  statusBadge?: ReactNode
  /** Kuzatilayotgan bot: xarita u bilan birga suriladi. */
  follow?: string | null
  /** Foydalanuvchi xaritani o'zi surdi — kuzatish to'xtaydi. */
  onFollowCancel?: () => void
  /** Tanlangan boy kon nishoni (xochcha va botdan punktir chiziq). */
  target?: MapTarget | null
  /** Qidirilgan ruda bloklari — ramka bilan belgilanadi (uzoqdan — nuqta). */
  blocks?: readonly CellRect[]
  /** Mineral nomi sayt tilida (qazilayotgan va kondagi minerallar uchun); berilmasa — o'yin kodidan. */
  itemLabel?: (code: string) => { name: string; imageUrl?: string | null }
  /** Qazish ko'paytmalari; kelmagan bo'lsa oynada faqat bazaviy drop. */
  miningProfile?: MiningProfile
  /** Bozordagi eng yaxshi xarid narxi, ₣/kg. */
  sale?: SaleRevenue
}

export interface MapTarget {
  pos: [number, number]
  from?: [number, number] | null
  label: string
  color: string
}

/** Pastki chapdagi yozuv: bot yoki hujayra ma'lumoti. */
interface CellLine {
  title: string
  rock?: string | null
  ores?: string | null
  sub: string | null
}

export interface AreaLabel {
  label: string
  bounds: ChunkBounds
}

const NO_BOTS: readonly CanvasBot[] = []
const NO_LABELS: readonly AreaLabel[] = []
const NO_HIGHLIGHT: ReadonlySet<number> = new Set()
/** Bir xil shaffoflikda chiziladigan yo'l bo'lagi (nuqtalar soni). */
const TRACK_RUN = 48
const BOT_RADIUS = 6.5

/** Tog' jinslari kodlari (o'yinda «Скала»). */
const FIRST_ROCK = 15
const LAST_ROCK = 31

const SPAN = TILE * CHUNK
const BUTTON_ZOOM = 1.6
const TILE_CACHE = 64
/** Bot yangi joyga shuncha vaqtda silliq o'tadi (recorder ~1 s da yuboradi — harakat uzilmaydi). */
const ANIM_MS = 1000
/** Bundan uzoq sakrash animatsiyasiz (teleport, boshqa yo'ldosh). */
const TELEPORT_CELLS = 120
/** Jonli qatlam kadri: ~30 kadr/s yetarli. */
const FRAME_MS = 33
const PULSE_MS = 1600
/** Kuzatish boshlanganda shundan uzoq bo'lsa — yaqinlashtiriladi. */
const FOLLOW_SCALE = 6
const MINI_W = 176
const MINI_H = 116

interface Anim {
  path: [number, number][]
  to: [number, number]
  cutTime: number | null
  start: number
}

function animState(a: Anim, now: number): { pos: [number, number]; drawn: [number, number][]; heading: number | null } {
  const k = a.start === 0 ? 1 : Math.min(1, Math.max(0, (now - a.start) / ANIM_MS))
  return polylineAt(a.path, k)
}

/** Yulduzli fon: bir marta chiziladigan takrorlanuvchi naqsh (chunk yo'q joylarda ko'rinadi). */
let starPattern: HTMLCanvasElement | null = null
function stars(): HTMLCanvasElement | null {
  if (starPattern || typeof document === 'undefined') return starPattern
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')
  if (!ctx) return null
  let seed = 1234567
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < 70; i++) {
    const b = 90 + rnd() * 140
    const tint = rnd()
    ctx.fillStyle = `rgba(${b * (tint > 0.7 ? 0.85 : 1)},${b},${b * (tint < 0.3 ? 0.85 : 1.05)},${0.35 + rnd() * 0.5})`
    const r = rnd() < 0.12 ? 1.4 : 0.8
    ctx.beginPath()
    ctx.arc(rnd() * 256, rnd() * 256, r, 0, Math.PI * 2)
    ctx.fill()
  }
  starPattern = c
  return c
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r)
  } else {
    ctx.rect(x, y, w, h)
  }
}

/**
 * O'yin xaritasi kanvasi: uzoqdan — chunk'lar asosiy jins rangida (overview), yaqinlashganda —
 * hujayralar relyef bilan (16×16 chunk'lik tile'lar bilan yuklanadi). Sichqoncha bilan surish,
 * g'ildirak/pinch bilan masshtab, hover'da hujayra ma'lumoti (blok butunligicha belgilanadi),
 * o'ng tugmada — o'yindagidek oyna (`MapCellMenu`).
 * <p>
 * Ikki qatlam: pastkisi — xarita va yo'llar (ko'rinish yoki ma'lumot o'zgarganda chiziladi),
 * ustkisi — botlar (real vaqtda silliq harakat, "jonli" halqa) va hover; u ~30 kadr/s da faqat
 * kerak bo'lganda (animatsiya, jonli bot, kuzatish) chiziladi.
 */
export default function GameMapCanvas({
  overview, mode, highlight, initialView, home, focus, onViewChange, bots = NO_BOTS, trackFrom = 0,
  areaLabels = NO_LABELS, tileAt, trackTo, historyBadge, statusBadge, follow = null, onFollowCancel,
  target = null, blocks, itemLabel, miningProfile, sale,
}: Props) {
  const { t, i18n } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<MapView | null>(initialView)
  const [hover, setHover] = useState<[number, number] | null>(null)
  /** O'ng tugma bilan tanlangan hujayra — oynasi ochiq. */
  const [menu, setMenu] = useState<[number, number] | null>(null)
  /** Oynada qo'lda tanlangan bot — hisob shuning modullari bilan. */
  const [menuBot, setMenuBot] = useState<string | null>(null)
  const [marks, setMarks] = useState<MapMark[]>(loadMarks)
  const [full, setFull] = useState(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinchDist = useRef<number | null>(null)
  const moved = useRef(false)
  const tileCanvases = useRef(new Map<string, { sig: string; canvas: HTMLCanvasElement }>())
  const anims = useRef(new Map<string, Anim>())
  const history = trackTo != null

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const on = () => setFull(!!wrapRef.current && document.fullscreenElement === wrapRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  // Birinchi marta — asosiy hudud ekranga sig'sin
  useEffect(() => {
    if (!view && size.w > 0) {
      const fit = home ? fitBounds(home, size.w, size.h) : fitView(overview.chunks, size.w, size.h)
      if (fit) setView(fit)
    }
  }, [view, size, home, overview.chunks])

  useEffect(() => {
    if (focus && size.w > 0) setView(fitBounds(focus.bounds, size.w, size.h))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.seq])

  // URL'ga yozish — harakat to'xtagach
  useEffect(() => {
    if (!view) return
    const id = window.setTimeout(() => onViewChange(view), 400)
    return () => window.clearTimeout(id)
  }, [view, onViewChange])

  // G'ildirak: React'ning onWheel passiv — sahifa aylanmasligi uchun o'zimiz ulaymiz
  useEffect(() => {
    const el = liveRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))
      setView((v) => v && zoomAt(v, factor, e.clientX - r.left, e.clientY - r.top, r.width, r.height))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Bot yangi joyga sakramasdan, burilish nuqtalari bo'ylab silliq o'tadi (tarix rejimida — darhol)
  useEffect(() => {
    const now = performance.now()
    const seen = new Set<string>()
    for (const b of bots) {
      if (!b.pos) continue
      seen.add(b.id)
      const to: [number, number] = [b.pos[0], b.pos[1]]
      const a = anims.current.get(b.id)
      if (!a || history) {
        anims.current.set(b.id, { path: [to], to, cutTime: null, start: 0 })
        continue
      }
      if (a.to[0] === to[0] && a.to[1] === to[1]) continue
      const cur = animState(a, now).pos
      const far = Math.max(Math.abs(cur[0] - to[0]), Math.abs(cur[1] - to[1])) > TELEPORT_CELLS
      if (far) {
        anims.current.set(b.id, { path: [to], to, cutTime: null, start: 0 })
        continue
      }
      const { path, cutTime } = buildAnimPath(a.to, cur, b.points, to)
      anims.current.set(b.id, { path, to, cutTime, start: now })
    }
    for (const id of [...anims.current.keys()]) if (!seen.has(id)) anims.current.delete(id)
  }, [bots, history])

  // Kuzatish boshlanganda — botga o'tib, kerak bo'lsa yaqinlashtirish
  useEffect(() => {
    if (!follow) return
    const b = bots.find((x) => x.id === follow)
    if (!b?.pos) return
    const [x, y] = b.pos
    setView((v) => (v ? { x: x + 0.5, y: y + 0.5, s: Math.max(v.s, FOLLOW_SCALE) } : v))
    // faqat kuzatish yoqilganda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow])

  const overviewIndex = useMemo(() => {
    const m = new Map<string, MapOverview['chunks'][number]>()
    for (const c of overview.chunks) m.set(`${c[0]},${c[1]}`, c)
    return m
  }, [overview.chunks])
  const occupied = useMemo(() => occupiedTiles(overview.chunks), [overview.chunks])

  const detail = !!view && view.s >= DETAIL_SCALE
  const wanted: TileRequest[] = (detail && view ? visibleTiles(view, size.w, size.h, occupied) : [])
    .map(([x, y]) => [x, y, tileAt ? tileAt(x, y) : null])
  const wantedKey = wanted.map(([x, y, at]) => `${x},${y}@${at}`).join(';')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableWanted = useMemo(() => wanted, [wantedKey])
  const tileResults = useMapTiles(stableWanted, overview.updatedAt)
  const tiles = tileResults.map((r) => r.data).filter((d): d is MapTile => !!d)
  const tilesSig = tiles.map((d) => `${d.key}@${d.loadedAt}`).join(';')
  const fetching = tileResults.some((r) => r.isFetching)

  const chunkIndex = useMemo(() => {
    const m = new Map<string, MapChunkCells>()
    for (const tile of tiles) for (const c of tile.chunks) m.set(`${c.x},${c.y}`, c)
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tilesSig])

  // Hozir turgan jins (old qatlam); blok qo'shni chunk'ga ham o'tishi mumkin
  const cellAt = useCallback((x: number, y: number) => {
    const c = chunkIndex.get(`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`)
    return c ? c.visible[(y & (CHUNK - 1)) * CHUNK + (x & (CHUNK - 1))] : null
  }, [chunkIndex])
  /** Hujayra turgan butun blok — o'yindagidek birdaniga belgilanadi; blok bo'lmasa — hujayraning o'zi. */
  const blockRect = useCallback((cell: [number, number] | null): CellRect | null => {
    if (!cell) return null
    const [x, y] = cell
    return rockBlockAt(cellAt, x, y) ?? { x, y, w: 1, h: 1 }
  }, [cellAt])
  const hoverRect = useMemo(() => blockRect(hover), [blockRect, hover])
  const menuRect = useMemo(() => blockRect(menu), [blockRect, menu])

  /** Tanlangan protofluid o'rnida paydo bo'lishi kutiladigan jinslar. */
  const forecast = useMemo(() => (menu ? protofluidForecast(cellAt, menu[0], menu[1]) : null), [cellAt, menu])

  const closeMenu = useCallback(() => setMenu(null), [])
  const toggleMenuMark = useCallback(() => {
    if (!menuRect) return
    const next = toggleMark(marks, menuRect)
    setMarks(next)
    saveMarks(next)
    setMenu(null)
  }, [marks, menuRect])

  const hlKey = [...highlight].sort((a, b) => a - b).join(',')

  /**
   * Jonli bot yo'lining oxirgi qismi (bot hozir yurib o'tayotgan burilishlar) pastki qatlamda
   * chizilmaydi — uni ustki qatlam bot belgisi bilan birga burilishlar bo'ylab silliq "cho'zadi".
   */
  const trimLive = (b: CanvasBot, now: number): BotTrackPoint[] => {
    const last = b.points[b.points.length - 1]
    if (history || !b.pos || !last || last[1] !== b.pos[0] || last[2] !== b.pos[1]) return b.points
    if (!isBotLive(b.lastSeenAt, now) || last[3] === 1) return b.points
    const a = anims.current.get(b.id)
    if (a && a.cutTime != null && a.to[0] === b.pos[0] && a.to[1] === b.pos[1]) {
      for (let i = b.points.length - 2; i >= Math.max(0, b.points.length - 64); i--) {
        if (b.points[i + 1][3] === 1) break
        if (b.points[i][0] === a.cutTime) return b.points.slice(0, i + 1)
      }
    }
    return b.points.slice(0, -1)
  }

  // Pastki qatlam: xarita, to'r, hudud nomlari, yo'llar
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !view || size.w === 0 || size.h === 0) return
    const frame = requestAnimationFrame(() => {
      const dpr = window.devicePixelRatio || 1
      const W = Math.round(size.w * dpr)
      const H = Math.round(size.h * dpr)
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.fillStyle = rgbCss(BACKGROUND)
      ctx.fillRect(0, 0, size.w, size.h)

      const { s } = view
      const left = view.x - size.w / 2 / s
      const top = view.y - size.h / 2 / s

      // Yulduzlar — sekin parallaks bilan (xarita ostida "chuqurlik")
      const st = stars()
      if (st) {
        const pattern = ctx.createPattern(st, 'repeat')
        if (pattern) {
          const ox = ((left * s * 0.12) % 256 + 256) % 256
          const oy = ((top * s * 0.12) % 256 + 256) % 256
          ctx.save()
          ctx.translate(-ox, -oy)
          ctx.fillStyle = pattern
          ctx.fillRect(ox, oy, size.w, size.h)
          ctx.restore()
        }
      }

      const sx = (wx: number) => Math.floor((wx - left) * s)
      const sy = (wy: number) => Math.floor((wy - top) * s)
      const near = nearLevel(s)
      const opts = { mode, highlight, relief: true, near }
      const hlMask = codesMask(highlight)

      for (const c of overview.chunks) {
        const x0 = sx(c[0] * CHUNK)
        const y0 = sy(c[1] * CHUNK)
        const x1 = sx((c[0] + 1) * CHUNK)
        const y1 = sy((c[1] + 1) * CHUNK)
        if (x1 < 0 || y1 < 0 || x0 > size.w || y0 > size.h) continue
        ctx.fillStyle = rgbCss(overviewColor(c[2], c[3], c[4], opts, hlMask))
        ctx.fillRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0))
      }

      if (detail) {
        const cache = tileCanvases.current
        for (const tile of tiles) {
          const sig = `${tile.loadedAt}|${mode}|${hlKey}|${near}`
          let entry = cache.get(tile.key)
          if (!entry || entry.sig !== sig) {
            const tc = entry?.canvas ?? document.createElement('canvas')
            tc.width = SPAN
            tc.height = SPAN
            const tctx = tc.getContext('2d')
            if (!tctx) continue
            const img = tctx.createImageData(SPAN, SPAN)
            for (const c of tile.chunks) {
              paintChunk(img.data, SPAN, (c.x - tile.tx * TILE) * CHUNK, (c.y - tile.ty * TILE) * CHUNK,
                c.terrain, c.visible, opts)
            }
            tctx.putImageData(img, 0, 0)
            entry = { sig, canvas: tc }
            cache.delete(tile.key)
            cache.set(tile.key, entry)
            // eng eski tile rasmlari tashlanadi
            while (cache.size > TILE_CACHE) cache.delete(cache.keys().next().value as string)
          }
          const x0 = sx(tile.tx * SPAN)
          const y0 = sy(tile.ty * SPAN)
          ctx.drawImage(entry.canvas, x0, y0, sx((tile.tx + 1) * SPAN) - x0, sy((tile.ty + 1) * SPAN) - y0)
        }
      }

      // Yaqindan — chunk chegaralari
      if (s >= 4) {
        ctx.strokeStyle = 'rgba(255,255,255,0.07)'
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let gx = Math.ceil(left / CHUNK) * CHUNK; gx <= left + size.w / s; gx += CHUNK) {
          ctx.moveTo(sx(gx) + 0.5, 0)
          ctx.lineTo(sx(gx) + 0.5, size.h)
        }
        for (let gy = Math.ceil(top / CHUNK) * CHUNK; gy <= top + size.h / s; gy += CHUNK) {
          ctx.moveTo(0, sy(gy) + 0.5)
          ctx.lineTo(size.w, sy(gy) + 0.5)
        }
        ctx.stroke()
      }

      if (areaLabels.length) {
        ctx.font = '600 12px system-ui, sans-serif'
        ctx.textBaseline = 'bottom'
        ctx.lineWidth = 3
        for (const a of areaLabels) {
          const x = Math.max(4, sx(a.bounds.x0 * CHUNK))
          const y = sy(a.bounds.y0 * CHUNK) - 4
          if (x > size.w || y < 12 || y > size.h + 12 || sx((a.bounds.x1 + 1) * CHUNK) < 0) continue
          ctx.strokeStyle = 'rgba(0,0,0,0.85)'
          ctx.strokeText(a.label, x, y)
          ctx.fillStyle = 'rgba(232,200,120,0.95)'
          ctx.fillText(a.label, x, y)
        }
      }

      if (bots.length) {
        // hujayra markazi, yaxlitlanmagan — chiziq silliq bo'lsin
        const px = (wx: number) => (wx + 0.5 - left) * s
        const py = (wy: number) => (wy + 0.5 - top) * s
        const now = trackTo ?? Date.now()
        const lw = Math.min(3.5, Math.max(1.5, s * 0.35))
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        for (const b of bots) {
          const runs: { path: Path2D; alpha: number }[] = []
          for (const seg of trackSegments(trimLive(b, Date.now()))) {
            for (let i = 0; i < seg.length - 1; i += TRACK_RUN) {
              const end = Math.min(seg.length - 1, i + TRACK_RUN)
              const path = new Path2D()
              path.moveTo(px(seg[i][1]), py(seg[i][2]))
              for (let j = i + 1; j <= end; j++) path.lineTo(px(seg[j][1]), py(seg[j][2]))
              runs.push({ path, alpha: trackAlpha(seg[end][0], trackFrom, now) })
            }
          }
          // avval butun yo'lning hoshiyasi, keyin rangi — bo'laklar ulanish joyida dog' qolmasin
          ctx.strokeStyle = 'rgba(0,0,0,0.75)'
          ctx.lineWidth = lw + 2
          for (const r of runs) {
            ctx.globalAlpha = r.alpha
            ctx.stroke(r.path)
          }
          ctx.strokeStyle = b.color
          ctx.lineWidth = lw
          for (const r of runs) {
            ctx.globalAlpha = r.alpha
            ctx.stroke(r.path)
          }
          ctx.globalAlpha = 1
        }
      }
    })
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, size, overview.chunks, mode, hlKey, tilesSig, detail, bots, trackFrom, trackTo, areaLabels])

  // Ustki qatlam: botlar (silliq harakat, jonli halqa, yo'nalish), yo'lning jonli uchi va hover
  useEffect(() => {
    const canvas = liveRef.current
    if (!canvas || !view || size.w === 0 || size.h === 0) return
    let raf = 0
    let last = -Infinity

    const draw = (tNow: number): boolean => {
      const dpr = window.devicePixelRatio || 1
      const W = Math.round(size.w * dpr)
      const H = Math.round(size.h * dpr)
      if (canvas.width !== W) canvas.width = W
      if (canvas.height !== H) canvas.height = H
      const ctx = canvas.getContext('2d')
      if (!ctx) return false
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size.w, size.h)
      const { s } = view
      const left = view.x - size.w / 2 / s
      const top = view.y - size.h / 2 / s
      const px = (wx: number) => (wx + 0.5 - left) * s
      const py = (wy: number) => (wy + 0.5 - top) * s
      const wall = Date.now()
      let busy = false

      const outline = (r: CellRect, color: string, width: number) => {
        // ostida qora hoshiya — och jinslarda (silikat, muz) ham ko'rinsin
        for (const [c, w] of [['rgba(11,11,16,0.75)', width + 2], [color, width]] as const) {
          ctx.strokeStyle = c
          ctx.lineWidth = w
          ctx.strokeRect(Math.floor((r.x - left) * s) - 0.5, Math.floor((r.y - top) * s) - 0.5,
            Math.max(r.w * s, 3) + 1, Math.max(r.h * s, 3) + 1)
        }
      }
      if (blocks) {
        const right = left + size.w / s
        const bottom = top + size.h / s
        for (const b of blocks) {
          if (b.x < right && b.y < bottom && b.x + b.w > left && b.y + b.h > top) outline(b, '#5ff0ff', 1.5)
        }
      }
      if (hoverRect) outline(hoverRect, '#ffffff', 1.5)
      if (menuRect) outline(menuRect, '#ffd36b', 2)
      for (const m of marks) drawMark(ctx, (m.x - left) * s, (m.y - top) * s, size.w, size.h)

      const lw = Math.min(3.5, Math.max(1.5, s * 0.35))
      const pulse = (tNow % PULSE_MS) / PULSE_MS
      for (const b of bots) {
        if (!b.pos) continue
        const a = anims.current.get(b.id)
        const state = a ? animState(a, tNow) : { pos: b.pos, drawn: [b.pos], heading: null }
        const [wx, wy] = state.pos
        if (a && a.start > 0 && tNow - a.start < ANIM_MS) busy = true
        const x = px(wx)
        const y = py(wy)
        const live = !history && isBotLive(b.lastSeenAt, wall)

        // yo'lning jonli uchi: oxirgi chizilgan nuqtadan burilishlar orqali bot belgisigacha
        const trimmed = trimLive(b, wall)
        if (trimmed !== b.points && trimmed.length > 0) {
          const p = trimmed[trimmed.length - 1]
          const path = new Path2D()
          path.moveTo(px(p[1]), py(p[2]))
          for (const pt of state.drawn) path.lineTo(px(pt[0]), py(pt[1]))
          if (state.drawn.length === 0) path.lineTo(x, y)
          ctx.lineJoin = 'round'
          ctx.lineCap = 'round'
          ctx.strokeStyle = 'rgba(0,0,0,0.75)'
          ctx.lineWidth = lw + 2
          ctx.stroke(path)
          ctx.strokeStyle = b.color
          ctx.lineWidth = lw
          ctx.stroke(path)
        }

        if (x < -160 || y < -30 || x > size.w + 30 || y > size.h + 30) continue
        if (live) busy = true
        drawBot(ctx, x, y, b, state.heading ?? botHeading(b.points, b.pos), live, !history && outOfEnergy(b.telemetry),
          b.id === follow, pulse)
      }

      if (target) {
        busy = true
        drawTarget(ctx, px, py, target, pulse, size.w, size.h)
      }

      // Kuzatish: xarita bot bilan birga suriladi
      if (follow) {
        const a = anims.current.get(follow)
        if (a) {
          const [fx, fy] = animState(a, tNow).pos
          if (Math.abs(fx + 0.5 - view.x) * s > 0.5 || Math.abs(fy + 0.5 - view.y) * s > 0.5) {
            setView((v) => (v ? { ...v, x: fx + 0.5, y: fy + 0.5 } : v))
          }
          if (a.start > 0 && tNow - a.start < ANIM_MS) busy = true
        }
      }
      return busy
    }

    const loop = (tNow: number) => {
      raf = 0
      let busy = true
      if (tNow - last >= FRAME_MS) {
        last = tNow
        busy = draw(tNow)
      }
      if (busy) raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      if (raf) cancelAnimationFrame(raf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, size, bots, hoverRect, menuRect, marks, follow, history, target, blocks])

  const local = (e: ReactPointerEvent) => {
    const r = liveRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const hoverAt = (p: { x: number; y: number }) => {
    if (!view) return
    const [wx, wy] = screenToWorld(view, p.x, p.y, size.w, size.h)
    setHover([Math.floor(wx), Math.floor(wy)])
  }

  // Xarita ustida brauzer menyusi chiqmaydi: hujayrada — o'yindagidek oyna, tugmalarda — hech narsa
  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (e.target !== liveRef.current || !view) return
    const r = liveRef.current.getBoundingClientRect()
    const [wx, wy] = screenToWorld(view, e.clientX - r.left, e.clientY - r.top, size.w, size.h)
    setMenu([Math.floor(wx), Math.floor(wy)])
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return // o'ng tugma — oyna uchun, xarita surilmaydi
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, local(e))
    moved.current = false
    pinchDist.current = null
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const p = local(e)
    const prev = pointers.current.get(e.pointerId)
    if (prev) {
      pointers.current.set(e.pointerId, p)
      if (Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) > 0) {
        if (!moved.current && follow) onFollowCancel?.()
        moved.current = true
      }
      if (pointers.current.size === 1) {
        setView((v) => v && { ...v, x: v.x - (p.x - prev.x) / v.s, y: v.y - (p.y - prev.y) / v.s })
      } else if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinchDist.current && dist > 0) {
          const f = dist / pinchDist.current
          setView((v) => v && zoomAt(v, f, (a.x + b.x) / 2, (a.y + b.y) / 2, size.w, size.h))
        }
        pinchDist.current = dist
      }
    }
    if (e.pointerType === 'mouse') hoverAt(p)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinchDist.current = null
    // sensorda bosish — hujayra ma'lumotini ko'rsatadi
    if (!moved.current && e.pointerType !== 'mouse') hoverAt(local(e))
  }

  const zoomCenter = (factor: number) =>
    setView((v) => v && zoomAt(v, factor, size.w / 2, size.h / 2, size.w, size.h))

  const fit = () => {
    onFollowCancel?.()
    const f = fitView(overview.chunks, size.w, size.h)
    if (f) setView(f)
  }

  const toggleFull = () => {
    const el = wrapRef.current
    if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen?.()
    else void el.requestFullscreen?.().catch(() => {})
  }

  const jump = (wx: number, wy: number) => {
    onFollowCancel?.()
    setView((v) => v && { ...v, x: wx, y: wy })
  }

  // mineral nomi sayt tilida (katalogdan); itemLabel berilmasa — o'yin kodidan
  const oreName = (code: string) => (itemLabel ? itemLabel(code).name : humanizeCode(code))

  /** Hujayra ma'lumoti: pastki chapdagi yozuv va (`menu`) o'ng tugma oynasi uchun. */
  const cellInfo = (hx: number, hy: number): CellLine & { menu: CellMenuInfo } => {
    const plain = { isRock: false, note: null, flags: null, shape: null, drops: [] }
    const cx = Math.floor(hx / CHUNK)
    const cy = Math.floor(hy / CHUNK)
    const ov = overviewIndex.get(`${cx},${cy}`)
    if (!ov) return { title: t('map.noChunk'), sub: null, menu: { ...plain, title: t('map.noChunk') } }
    const cells = detail ? chunkIndex.get(`${cx},${cy}`) : undefined
    const chunkLine = t('map.chunkInfo', { x: cx, y: cy, pct: ov[3] })
    const oresLine = (codes: string[]) =>
      t('map.deposits.oresLine', { ores: [...new Set(codes)].map(oreName).join(', ') })
    if (!cells) {
      const dep = rockDepositInfo(ov[2])
      const title = `${t(`map.cell.${cellKey(ov[2])}`)} · ${t('map.mainRock')}`
      return {
        title,
        ores: dep && oresLine([dep.mainOre, ...dep.formations.map((f) => f.oreCode)]),
        sub: chunkLine,
        // yaqin masshtabda hujayralar shunchaki hali yuklanmoqda
        menu: { ...plain, title, note: t(detail ? 'map.loading' : 'map.zoomForDetail') },
      }
    }
    const i = (hy - cy * CHUNK) * CHUNK + (hx - cx * CHUNK)
    const visible = cells.visible[i]
    const code = knownCell(cells.terrain[i], visible)
    const name = t(`map.cell.${cellKey(code)}`)
    // bo'sh hujayrada qaziladigan narsa yo'q — blok va rudalar faqat jins turgan joyda
    const solid = isSolid(visible)
    const dep = solid ? rockDepositInfo(code) : null
    const block = solid ? rockBlockAt(cellAt, hx, hy) : null
    const state = t(visible === EMPTY ? 'map.empty' : 'map.unexplored')
    const shape = block && block.w * block.h > 1 ? block.shape.replace('x', '×') : null
    // sarlavha o'yindagidek: aniq blok nomi («Кварцевый массив»), jins nomi — ostida
    const title = block
      ? t(`map.formation.${block.kindKey}`)
      : solid ? name : isSpace(code) ? state.charAt(0).toUpperCase() + state.slice(1) : `${name} · ${state}`
    return {
      title: shape ? `${title} (${shape})` : title,
      rock: block ? name : null,
      ores: block ? oresLine(block.ores) : dep && oresLine([dep.mainOre]),
      sub: chunkLine,
      menu: {
        isRock: solid && code >= FIRST_ROCK && code <= LAST_ROCK,
        title,
        note: block ? name : solid && code === PROTOFLUID ? t('map.menu.protofluidNote') : null,
        flags: cellFlags(visible),
        shape,
        drops: solid ? blockDrops(code, block?.shape ?? '1x1') : [],
      },
    }
  }

  // Hover ma'lumoti: bot belgisi ustida — bot, aks holda hujayra
  let info: CellLine | null = null
  const nearBot = hover && view
    ? bots.find((b) => b.pos && Math.max(Math.abs(b.pos[0] - hover[0]), Math.abs(b.pos[1] - hover[1]))
      <= Math.max(0, (BOT_RADIUS + 3) / view.s))
    : undefined
  if (nearBot) {
    const wall = Date.now()
    const locale = intlLocale(i18n.language)
    const liveBot = !history && isBotLive(nearBot.lastSeenAt, wall)
    // to'xtagan botning oxirgi yuki va energiyasi ham ko'rinadi, holati (qazish, zZz) — faqat jonlisiniki
    const lastTel = history ? null : nearBot.telemetry
    const tel = liveBot ? lastTel : null
    const idleMin = tel ? botIdleMinutes(tel, wall) : null
    const titleParts = [nearBot.label]
    if (tel?.status === 'docked') titleParts.push(tel.baseName || t('map.botStatus.docked'))
    else if (tel?.status === 'idle') titleParts.push(idleMin != null && idleMin > 0 ? t('map.botStatus.idleMin', { min: idleMin }) : t('map.botStatus.idleShort'))
    else if (tel?.status === 'mining') titleParts.push(t('map.botStatus.mining'))
    const mining = tel ? botMining(tel, nearBot.lastSeenAt ? Date.parse(nearBot.lastSeenAt) : null) : null
    if (mining && tel?.status === 'mining') {
      titleParts.push(formatMiningDuration(miningElapsed(mining, wall, true)))
    }
    const subParts: string[] = []
    if (lastTel?.cargoKg != null) subParts.push(`${t('map.botStatus.cargo')}: ${formatBotCargo(lastTel.cargoKg, locale)} ${t('map.botStatus.kg')}`)
    if (outOfEnergy(lastTel)) subParts.push(t('map.botStatus.noEnergy'))
    if (nearBot.lastSeenAt) subParts.push(t('map.botLastSeen', { time: relativeTime(nearBot.lastSeenAt, locale) }))
    const minedNow = mining?.active.slice(0, 4).map((i) => {
      const name = oreName(i.code)
      return `${name} ${t('map.botMining.perHour', { value: formatMiningRate(i.rate, locale) })}`
    }) ?? []
    const minedMore = mining ? mining.active.length - minedNow.length : 0
    info = {
      title: titleParts.join(' · '),
      ores: minedNow.length > 0
        ? t('map.botMining.oresLine', { ores: minedNow.join(', ') + (minedMore > 0 ? ` +${minedMore}` : '') })
        : null,
      sub: subParts.length > 0 ? subParts.join(' · ') : null,
    }
  } else if (hover) {
    info = cellInfo(hover[0], hover[1])
  }

  const menuInfo = menu && {
    ...cellInfo(menu[0], menu[1]).menu,
    forecast: forecast && t('map.menu.protofluidForecast', {
      rocks: forecast.map((k) => t(`map.cell.${k}`)).join(', '),
    }),
  }
  const menuMining = ((): CellMenuMining | null => {
    if (!menu || !miningProfile?.capturedAt) return null
    const known = bots.flatMap((b) => {
      const m = miningProfile.bots.find((e) => e.id === b.id)
      return m ? [{ id: b.id, label: b.label, pos: b.pos, mining: m }] : []
    })
    return {
      skills: miningProfile.skills,
      region: satelliteAtCell(menu[0], menu[1])?.rockMining ?? 1,
      bots: known,
      botId: miningBotFor(known, menu, menuBot, follow ?? null),
      onBot: setMenuBot,
    }
  })()

  const btn = `w-8 h-8 flex items-center justify-center rounded-md bg-dark-card/90 border border-dark-border
    text-skin-muted hover:text-dark-gold hover:border-dark-border-hover transition-colors shadow-panel`
  const bar = view ? scaleBar(view.s) : null

  return (
    <div
      ref={wrapRef}
      onContextMenu={onContextMenu}
      className={`relative overflow-hidden bg-[#0b0b10] ${
        // sarlavha va rejim tugmalari (~15rem) bilan bir ekranga sig'adi
        full ? 'h-screen w-screen' : 'h-[calc(100dvh-15rem)] min-h-[460px] rounded-xl border'
      } ${historyBadge ? 'border-amber-500/50' : 'border-dark-border'}`}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" aria-hidden="true" />
      <canvas
        ref={liveRef}
        className="absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') setHover(null) }}
        onDoubleClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setView((v) => v && zoomAt(v, 2, e.clientX - r.left, e.clientY - r.top, size.w, size.h))
        }}
      />

      <div className="absolute top-2 right-2 flex flex-col gap-1.5">
        <button type="button" className={btn} onClick={() => zoomCenter(BUTTON_ZOOM)} title={t('map.zoomIn')}
          aria-label={t('map.zoomIn')}>
          <Plus size={15} />
        </button>
        <button type="button" className={btn} onClick={() => zoomCenter(1 / BUTTON_ZOOM)} title={t('map.zoomOut')}
          aria-label={t('map.zoomOut')}>
          <Minus size={15} />
        </button>
        <button type="button" className={btn} onClick={fit} title={t('map.fit')} aria-label={t('map.fit')}>
          <Scan size={14} />
        </button>
        <button type="button" className={btn} onClick={toggleFull}
          title={t(full ? 'map.exitFullscreen' : 'map.fullscreen')}
          aria-label={t(full ? 'map.exitFullscreen' : 'map.fullscreen')}>
          {full ? <Minimize2 size={14} /> : <Maximize size={14} />}
        </button>
      </div>

      <div className="absolute top-2 left-2 right-12 flex flex-wrap items-center gap-2 pointer-events-none">
        {statusBadge}
        {historyBadge}
        {!detail && view && (
          <span className="flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-dark-card/85
            border border-dark-border text-skin-muted">
            <ZoomIn size={12} /> {t('map.zoomForDetail')}
          </span>
        )}
        {fetching && (
          <span className="flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-dark-card/85
            border border-dark-border text-skin-muted">
            <Spinner className="!w-3 !h-3 !border" /> {t('map.loading')}
          </span>
        )}
      </div>

      {hover && info && (
        <div className="absolute bottom-2 left-2 max-w-[calc(100%-13rem)] text-xs px-2.5 py-1.5 rounded-md
          bg-dark-card/90 border border-dark-border pointer-events-none space-y-0.5 shadow-panel">
          <div className="font-mono text-[11px] text-dark-gold/90 tabular-nums">{formatCoord(hover[0], hover[1])}</div>
          <div className="text-skin-base">{info.title}</div>
          {info.rock && <div className="text-[11px] text-skin-muted">{info.rock}</div>}
          {info.ores && <div className="text-[11px] text-amber-300 font-medium">{info.ores}</div>}
          {info.sub && <div className="text-[11px] text-skin-dark">{info.sub}</div>}
        </div>
      )}

      {menuInfo && menu && menuRect && view && (
        <MapCellMenu
          key={menu.join()}
          cell={menu}
          info={menuInfo}
          mining={menuMining}
          anchor={{
            left: (menuRect.x - view.x) * view.s + size.w / 2,
            right: (menuRect.x + menuRect.w - view.x) * view.s + size.w / 2,
            top: (menuRect.y - view.y) * view.s + size.h / 2,
          }}
          size={size}
          marked={hasMark(marks, menuRect)}
          onToggleMark={toggleMenuMark}
          onClose={closeMenu}
          itemLabel={itemLabel ?? ((code) => ({ name: humanizeCode(code) }))}
          sale={sale}
          locale={intlLocale(i18n.language)}
        />
      )}

      <div className="absolute bottom-2 right-2 flex flex-col items-end gap-1.5 pointer-events-none">
        {bar && (
          <div className="flex flex-col items-end text-[10px] text-skin-muted tabular-nums" data-testid="map-scale">
            <span className="px-1">{t('map.scaleCells', { n: bar.n.toLocaleString(intlLocale(i18n.language)) })}</span>
            <span
              className="h-1.5 border-x border-b border-skin-muted/80"
              style={{ width: Math.round(bar.px) }}
              aria-hidden="true"
            />
          </div>
        )}
        {view && (
          <MiniMap
            chunks={overview.chunks}
            mode={mode}
            view={view}
            size={size}
            bots={bots}
            onJump={jump}
            title={t('map.minimap')}
          />
        )}
      </div>
    </div>
  )
}

/** Bot belgisi: jonli halqa, yo'nalish strelkasi, tana va nom yorlig'i. */
function drawBot(
  ctx: CanvasRenderingContext2D, x: number, y: number, b: CanvasBot, heading: number | null,
  live: boolean, noEnergy: boolean, followed: boolean, pulse: number,
) {
  if (live) {
    ctx.beginPath()
    ctx.arc(x, y, BOT_RADIUS + 2 + pulse * 14, 0, Math.PI * 2)
    ctx.strokeStyle = b.color
    ctx.globalAlpha = 0.6 * (1 - pulse)
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (heading != null) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(heading)
    ctx.beginPath()
    ctx.moveTo(BOT_RADIUS + 8, 0)
    ctx.lineTo(BOT_RADIUS + 1.5, -5)
    ctx.lineTo(BOT_RADIUS + 1.5, 5)
    ctx.closePath()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#0b0b10'
    ctx.stroke()
    ctx.fillStyle = b.color
    ctx.fill()
    ctx.restore()
  }
  ctx.beginPath()
  ctx.arc(x, y, BOT_RADIUS, 0, Math.PI * 2)
  ctx.fillStyle = b.color
  ctx.globalAlpha = live ? 1 : 0.75
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.lineWidth = 2.5
  ctx.strokeStyle = followed ? '#e8c878' : '#0b0b10'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y, 2.2, 0, Math.PI * 2)
  ctx.fillStyle = '#0b0b10'
  ctx.fill()

  const isIdle = live && b.telemetry?.status === 'idle'
  const pillLabel = `${b.label}${isIdle ? ' · zZz' : ''}${noEnergy ? ' ⚡' : ''}`

  ctx.font = '600 11px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  const tw = ctx.measureText(pillLabel).width
  const lx = x + BOT_RADIUS + 9
  const pad = live ? 17 : 7
  pill(ctx, lx, y - 9, tw + pad + 7, 18, 5)
  ctx.fillStyle = 'rgba(11,11,16,0.86)'
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = noEnergy
    ? 'rgba(248,113,113,0.9)'
    : followed
      ? 'rgba(232,200,120,0.9)'
      : isIdle
        ? 'rgba(251,191,36,0.65)'
        : 'rgba(255,255,255,0.16)'
  ctx.stroke()
  if (live) {
    ctx.beginPath()
    ctx.arc(lx + 8.5, y, 3, 0, Math.PI * 2)
    ctx.fillStyle = noEnergy ? '#f87171' : isIdle ? '#fbbf24' : '#34d399'
    ctx.fill()
  }
  ctx.fillStyle = live ? '#ffffff' : 'rgba(255,255,255,0.7)'
  ctx.fillText(pillLabel, lx + pad, y + 0.5)
}

/** Foydalanuvchi belgisi: uchi blok markazida turgan bayroqcha; har masshtabda bir xil kattalikda. */
function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  if (x < -20 || y < -4 || x > w + 4 || y > h + 26) return
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x, y - 22)
  ctx.lineTo(x + 15, y - 17)
  ctx.lineTo(x, y - 11)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'rgba(11,11,16,0.9)'
  ctx.lineWidth = 4.5
  ctx.stroke()
  ctx.fillStyle = '#ffd36b'
  ctx.fill()
  ctx.strokeStyle = '#ffd36b'
  ctx.lineWidth = 2
  ctx.stroke()
}

/** Tanlangan kon nishoni: botdan punktir chiziq, pulsatsiyalanuvchi halqa, xochcha va yorliq. */
function drawTarget(
  ctx: CanvasRenderingContext2D,
  px: (wx: number) => number,
  py: (wy: number) => number,
  target: MapTarget,
  pulse: number,
  w: number,
  h: number,
) {
  const tx = px(target.pos[0])
  const ty = py(target.pos[1])

  if (target.from) {
    const fx = px(target.from[0])
    const fy = py(target.from[1])
    ctx.save()
    ctx.setLineDash([6, 4])
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(fx, fy)
    ctx.lineTo(tx, ty)
    ctx.lineWidth = 3.5
    ctx.strokeStyle = 'rgba(11,11,16,0.8)'
    ctx.stroke()
    ctx.lineWidth = 1.75
    ctx.strokeStyle = target.color
    ctx.stroke()
    ctx.setLineDash([])

    if (Math.hypot(tx - fx, ty - fy) > 90) {
      const mx = (fx + tx) / 2
      const my = (fy + ty) / 2
      if (mx >= -40 && mx <= w + 40 && my >= -20 && my <= h + 20) {
        const distLabel = `${Math.round(Math.hypot(target.pos[0] - target.from[0], target.pos[1] - target.from[1]))}`
        ctx.font = '600 10px ui-monospace, monospace'
        ctx.textBaseline = 'middle'
        const tw = ctx.measureText(distLabel).width
        pill(ctx, mx - tw / 2 - 5, my - 8, tw + 10, 16, 4)
        ctx.fillStyle = 'rgba(11,11,16,0.88)'
        ctx.fill()
        ctx.lineWidth = 1
        ctx.strokeStyle = target.color
        ctx.stroke()
        ctx.fillStyle = '#e8c878'
        ctx.fillText(distLabel, mx - tw / 2, my + 0.5)
      }
    }
    ctx.restore()
  }

  if (tx < -140 || ty < -60 || tx > w + 140 || ty > h + 60) return

  // Pulsatsiyalanuvchi halqa
  ctx.beginPath()
  ctx.arc(tx, ty, 10 + pulse * 14, 0, Math.PI * 2)
  ctx.strokeStyle = target.color
  ctx.globalAlpha = 0.75 * (1 - pulse)
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.globalAlpha = 1

  // Xochcha
  ctx.save()
  ctx.strokeStyle = '#0b0b10'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(tx, ty, 8, 0, Math.PI * 2)
  ctx.moveTo(tx - 14, ty)
  ctx.lineTo(tx - 5, ty)
  ctx.moveTo(tx + 5, ty)
  ctx.lineTo(tx + 14, ty)
  ctx.moveTo(tx, ty - 14)
  ctx.lineTo(tx, ty - 5)
  ctx.moveTo(tx, ty + 5)
  ctx.lineTo(tx, ty + 14)
  ctx.stroke()

  ctx.strokeStyle = target.color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(tx, ty, 8, 0, Math.PI * 2)
  ctx.moveTo(tx - 14, ty)
  ctx.lineTo(tx - 5, ty)
  ctx.moveTo(tx + 5, ty)
  ctx.lineTo(tx + 14, ty)
  ctx.moveTo(tx, ty - 14)
  ctx.lineTo(tx, ty - 5)
  ctx.moveTo(tx, ty + 5)
  ctx.lineTo(tx, ty + 14)
  ctx.stroke()

  ctx.font = '600 11px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  const tw = ctx.measureText(target.label).width
  const pw = tw + 14
  const px0 = Math.max(4, Math.min(w - pw - 4, tx - pw / 2))
  const py0 = Math.max(4, ty - 28)
  pill(ctx, px0, py0, pw, 18, 5)
  ctx.fillStyle = 'rgba(11,11,16,0.9)'
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = target.color
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(target.label, px0 + 7, py0 + 9.5)
  ctx.restore()
}

/** Mini-xarita: butun xarita kichik ko'rinishda, ekrandagi qism ramkada; bosilsa — o'sha joyga. */
function MiniMap({ chunks, mode, view, size, bots, onJump, title }: {
  chunks: MapOverview['chunks']
  mode: MapMode
  view: MapView
  size: { w: number; h: number }
  bots: readonly CanvasBot[]
  onJump: (wx: number, wy: number) => void
  title: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  // Xaritaning o'zi bir marta (chunk'lar yoki rejim o'zgarganda) chiziladi
  const base = useMemo(() => {
    if (chunks.length === 0 || typeof document === 'undefined') return null
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    for (const c of chunks) {
      if (c[0] < x0) x0 = c[0]
      if (c[1] < y0) y0 = c[1]
      if (c[0] > x1) x1 = c[0]
      if (c[1] > y1) y1 = c[1]
    }
    const pad = 4
    const k = Math.min((MINI_W - pad * 2) / ((x1 - x0 + 1) * CHUNK), (MINI_H - pad * 2) / ((y1 - y0 + 1) * CHUNK))
    const ox = (MINI_W - (x1 - x0 + 1) * CHUNK * k) / 2
    const oy = (MINI_H - (y1 - y0 + 1) * CHUNK * k) / 2
    const canvas = document.createElement('canvas')
    canvas.width = MINI_W
    canvas.height = MINI_H
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    const opts = { mode, highlight: NO_HIGHLIGHT }
    const cs = Math.max(1, CHUNK * k)
    for (const c of chunks) {
      ctx.fillStyle = rgbCss(overviewColor(c[2], c[3], c[4], opts, 0))
      ctx.fillRect(ox + (c[0] - x0) * CHUNK * k, oy + (c[1] - y0) * CHUNK * k, cs, cs)
    }
    return { canvas, wx0: x0 * CHUNK, wy0: y0 * CHUNK, k, ox, oy }
  }, [chunks, mode])

  useEffect(() => {
    const c = ref.current
    if (!c || !base) return
    const dpr = window.devicePixelRatio || 1
    c.width = MINI_W * dpr
    c.height = MINI_H * dpr
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, MINI_W, MINI_H)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(base.canvas, 0, 0)
    const mx = (wx: number) => base.ox + (wx - base.wx0) * base.k
    const my = (wy: number) => base.oy + (wy - base.wy0) * base.k
    for (const b of bots) {
      if (!b.pos) continue
      ctx.beginPath()
      ctx.arc(mx(b.pos[0]), my(b.pos[1]), 2.2, 0, Math.PI * 2)
      ctx.fillStyle = b.color
      ctx.fill()
    }
    const w = Math.max(4, (size.w / view.s) * base.k)
    const h = Math.max(4, (size.h / view.s) * base.k)
    ctx.strokeStyle = 'rgba(232,200,120,0.95)'
    ctx.lineWidth = 1.25
    ctx.strokeRect(mx(view.x) - w / 2, my(view.y) - h / 2, w, h)
  }, [base, view, size, bots])

  if (!base) return null
  return (
    <canvas
      ref={ref}
      title={title}
      aria-label={title}
      data-testid="map-minimap"
      className="hidden sm:block pointer-events-auto cursor-pointer rounded-md border border-dark-border
        bg-[#0b0b10]/90 shadow-panel"
      style={{ width: MINI_W, height: MINI_H }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        onJump(
          base.wx0 + (e.clientX - r.left - base.ox) / base.k,
          base.wy0 + (e.clientY - r.top - base.oy) / base.k,
        )
      }}
    />
  )
}

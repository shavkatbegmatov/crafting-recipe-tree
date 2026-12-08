import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Maximize, Minus, Plus, ZoomIn } from 'lucide-react'
import type { BotTrackPoint, MapOverview } from '../../api/map'
import { useMapTiles } from '../../hooks/useMap'
import type { MapChunkCells, MapTile, TileRequest } from '../../hooks/useMap'
import {
  BACKGROUND, CHUNK, cellKey, codesMask, isExplored, knownCell, overviewColor, paintChunk, rgbCss,
} from '../../utils/mapCells'
import type { MapMode } from '../../utils/mapCells'
import { trackAlpha, trackSegments } from '../../utils/mapBots'
import { intlLocale, relativeTime } from '../../utils/market'
import {
  DETAIL_SCALE, TILE, fitBounds, fitView, occupiedTiles, screenToWorld, visibleTiles, zoomAt,
} from '../../utils/mapView'
import type { ChunkBounds, MapView } from '../../utils/mapView'
import Spinner from '../ui/Spinner'

/** Xaritada chiziladigan bot: yo'li (vaqt bo'yicha) va hozirgi joyi. */
export interface CanvasBot {
  id: string
  label: string
  color: string
  points: BotTrackPoint[]
  pos: [number, number] | null
  lastSeenAt: string | null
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
}

export interface AreaLabel {
  label: string
  bounds: ChunkBounds
}

const NO_BOTS: readonly CanvasBot[] = []
const NO_LABELS: readonly AreaLabel[] = []
/** Bir xil shaffoflikda chiziladigan yo'l bo'lagi (nuqtalar soni). */
const TRACK_RUN = 48
const BOT_RADIUS = 5.5

const SPAN = TILE * CHUNK
const BUTTON_ZOOM = 1.6
const TILE_CACHE = 64

/**
 * O'yin xaritasi kanvasi: uzoqdan — chunk'lar asosiy jins rangida (overview), yaqinlashganda —
 * hujayralar (16×16 chunk'lik tile'lar bilan yuklanadi). Sichqoncha bilan surish, g'ildirak/pinch
 * bilan masshtab, hover'da hujayra ma'lumoti. Ustida — botlar yo'li va oxirgi joyi.
 */
export default function GameMapCanvas({
  overview, mode, highlight, initialView, home, focus, onViewChange, bots = NO_BOTS, trackFrom = 0,
  areaLabels = NO_LABELS, tileAt, trackTo, historyBadge,
}: Props) {
  const { t, i18n } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<MapView | null>(initialView)
  const [hover, setHover] = useState<[number, number] | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinchDist = useRef<number | null>(null)
  const moved = useRef(false)
  const tileCanvases = useRef(new Map<string, { sig: string; canvas: HTMLCanvasElement }>())

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      setSize({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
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
    const el = canvasRef.current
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

  const hlKey = [...highlight].sort((a, b) => a - b).join(',')

  // Chizish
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
      const sx = (wx: number) => Math.floor((wx - left) * s)
      const sy = (wy: number) => Math.floor((wy - top) * s)
      const opts = { mode, highlight }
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
          const sig = `${tile.loadedAt}|${mode}|${hlKey}`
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
          for (const seg of trackSegments(b.points)) {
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
        ctx.font = '600 11px system-ui, sans-serif'
        ctx.textBaseline = 'middle'
        for (const b of bots) {
          if (!b.pos) continue
          const x = px(b.pos[0])
          const y = py(b.pos[1])
          if (x < -80 || y < -20 || x > size.w + 20 || y > size.h + 20) continue
          ctx.beginPath()
          ctx.arc(x, y, BOT_RADIUS, 0, Math.PI * 2)
          ctx.fillStyle = b.color
          ctx.fill()
          ctx.lineWidth = 2
          ctx.strokeStyle = '#000'
          ctx.stroke()
          ctx.lineWidth = 3
          ctx.strokeStyle = 'rgba(0,0,0,0.85)'
          ctx.strokeText(b.label, x + BOT_RADIUS + 4, y)
          ctx.fillStyle = '#fff'
          ctx.fillText(b.label, x + BOT_RADIUS + 4, y)
        }
      }

      if (hover) {
        const [hx, hy] = hover
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'
        ctx.lineWidth = 1
        const cs = Math.max(s, 3)
        ctx.strokeRect(sx(hx) - 0.5, sy(hy) - 0.5, cs + 1, cs + 1)
      }
    })
    return () => cancelAnimationFrame(frame)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, size, overview.chunks, mode, hlKey, tilesSig, detail, hover, bots, trackFrom, trackTo, areaLabels])

  const local = (e: ReactPointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const hoverAt = (p: { x: number; y: number }) => {
    if (!view) return
    const [wx, wy] = screenToWorld(view, p.x, p.y, size.w, size.h)
    setHover([Math.floor(wx), Math.floor(wy)])
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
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
      if (Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y) > 0) moved.current = true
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
    const f = fitView(overview.chunks, size.w, size.h)
    if (f) setView(f)
  }

  // Hover ma'lumoti: bot belgisi ustida — bot, aks holda hujayra
  let info: { title: string; sub: string | null } | null = null
  const nearBot = hover && view
    ? bots.find((b) => b.pos && Math.max(Math.abs(b.pos[0] - hover[0]), Math.abs(b.pos[1] - hover[1]))
      <= Math.max(0, (BOT_RADIUS + 2) / view.s))
    : undefined
  if (nearBot) {
    info = {
      title: nearBot.label,
      sub: nearBot.lastSeenAt
        ? t('map.botLastSeen', { time: relativeTime(nearBot.lastSeenAt, intlLocale(i18n.language)) })
        : null,
    }
  } else if (hover) {
    const [hx, hy] = hover
    const cx = Math.floor(hx / CHUNK)
    const cy = Math.floor(hy / CHUNK)
    const ov = overviewIndex.get(`${cx},${cy}`)
    if (!ov) {
      info = { title: t('map.noChunk'), sub: null }
    } else {
      const cells = detail ? chunkIndex.get(`${cx},${cy}`) : undefined
      const chunkLine = t('map.chunkInfo', { x: cx, y: cy, pct: ov[3] })
      if (cells) {
        const i = (hy - cy * CHUNK) * CHUNK + (hx - cx * CHUNK)
        const code = knownCell(cells.terrain[i], cells.visible[i])
        const name = t(`map.cell.${cellKey(code)}`)
        info = {
          title: isExplored(cells.visible[i]) ? name : `${name} · ${t('map.unexplored')}`,
          sub: chunkLine,
        }
      } else {
        info = { title: `${t(`map.cell.${cellKey(ov[2])}`)} · ${t('map.mainRock')}`, sub: chunkLine }
      }
    }
  }

  const btn = `w-8 h-8 flex items-center justify-center rounded-md bg-dark-card/90 border border-dark-border
    text-skin-muted hover:text-dark-gold hover:border-dark-border-hover transition-colors`

  return (
    <div
      ref={wrapRef}
      className={`relative h-[66vh] min-h-[420px] rounded-xl overflow-hidden border ${
        historyBadge ? 'border-amber-500/50' : 'border-dark-border'
      }`}
    >
      <canvas
        ref={canvasRef}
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
          <Maximize size={14} />
        </button>
      </div>

      <div className="absolute top-2 left-2 right-12 flex flex-wrap items-center gap-2 pointer-events-none">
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
        <div className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] text-xs px-2.5 py-1.5 rounded-md
          bg-dark-card/90 border border-dark-border pointer-events-none space-y-0.5">
          <div className="font-mono text-[11px] text-skin-muted">X {hover[0]} · Y {hover[1]}</div>
          <div className="text-skin-base">{info.title}</div>
          {info.sub && <div className="text-[11px] text-skin-dark">{info.sub}</div>}
        </div>
      )}
    </div>
  )
}

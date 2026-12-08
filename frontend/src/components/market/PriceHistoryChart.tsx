import { useEffect, useMemo, useRef, useState } from 'react'
import type { MarketPricePoint } from '../../api/market'
import { formatPrice, formatTick, nearestIndex, niceTicks, valueDomain } from '../../utils/market'

// Seriya ranglari — dataviz validatoridan o'tgan juftlik (#1a1610 panel foni ustida):
// CVD ΔE 27.5, kontrast ≥ 3:1. Matn hech qachon seriya rangida emas — faqat chiziq/nuqta.
export const SERIES_COLORS = { ask: '#338ced', bid: '#e76624' } as const
const SURFACE = '#1a1610'
const GRID = 'rgba(212, 196, 160, 0.08)'
const AXIS = '#3a3228'
const INK = '#d4c4a0'
const INK_MUTED = '#8a7a60'

const MARGIN = { top: 12, right: 72, bottom: 26, left: 56 }
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const TIME_STEPS = [5 * MIN, 15 * MIN, 30 * MIN, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY]

type SeriesKey = 'bestAsk' | 'bestBid'
const SERIES: { key: SeriesKey; color: string }[] = [
  { key: 'bestAsk', color: SERIES_COLORS.ask },
  { key: 'bestBid', color: SERIES_COLORS.bid },
]

interface Props {
  points: MarketPricePoint[]
  locale: string
  askLabel: string
  bidLabel: string
  screenshotLabel: string
  clippedNote: string
  ariaLabel: string
  dimmed?: boolean
  height?: number
  /** Ko'rilayotgan snapshot vaqti (unix ms) — vertikal chiziq bilan belgilanadi. */
  marker?: number | null
  /** Grafikni bosish — shu nuqtadagi snapshotni ochish (unix ms). */
  onPick?: (t: number) => void
}

/**
 * Eng yaxshi sotish (ask) va xarid (bid) narxlari tarixi — zinapoya chiziq: narx keyingi
 * o'zgarishgacha o'zgarmaydi. Kursor/klaviatura bilan eng yaqin vaqt nuqtasi tanlanadi va
 * ikkala seriya qiymati tooltipda ko'rsatiladi.
 */
export default function PriceHistoryChart({
  points, locale, askLabel, bidLabel, screenshotLabel, clippedNote, ariaLabel, dimmed, height = 240, marker, onPick,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Ma'lumot o'zgarsa eski indeks boshqa nuqtaga tegishli bo'lib qolmasin
  useEffect(() => setHover(null), [points])

  const plotW = Math.max(0, width - MARGIN.left - MARGIN.right)
  const plotH = height - MARGIN.top - MARGIN.bottom

  const geo = useMemo(() => {
    if (points.length === 0 || plotW <= 0) return null
    const times = points.map((p) => Date.parse(p.capturedAt))
    let tMin = times[0]
    let tMax = times[times.length - 1]
    if (tMax - tMin < MIN) {
      tMin -= 30 * MIN
      tMax += 30 * MIN
    }
    const values: number[] = []
    points.forEach((p) => {
      if (p.bestAsk != null) values.push(p.bestAsk)
      if (p.bestBid != null) values.push(p.bestBid)
    })
    const dom = valueDomain(values)
    if (!dom) return null
    const yTicks = niceTicks(dom.min, dom.max, 4)
    const yMin = yTicks[0]
    const yMax = yTicks[yTicks.length - 1]

    const x = (t: number) => MARGIN.left + ((t - tMin) / (tMax - tMin)) * plotW
    const y = (v: number) => MARGIN.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH
    const xs = times.map(x)

    const paths = SERIES.map(({ key, color }) => {
      let d = ''
      let open = false
      let last: { x: number; y: number; v: number } | null = null
      points.forEach((p, i) => {
        const v = p[key]
        if (v == null) {
          open = false
          return
        }
        const px = xs[i]
        const py = y(v)
        // Zinapoya: oldingi narx shu nuqtagacha davom etadi, keyin yangi narxga o'tadi
        d += open ? `H${px.toFixed(1)}V${py.toFixed(1)}` : `M${px.toFixed(1)},${py.toFixed(1)}`
        open = true
        last = { x: px, y: py, v }
      })
      return { key, color, d, last: last as { x: number; y: number; v: number } | null }
    })

    // Vaqt o'qi: kenglikka sig'adigan eng kichik qadam, mahalliy vaqt bo'yicha tekislangan
    const maxTicks = Math.max(2, Math.floor(plotW / 90))
    const span = tMax - tMin
    const step = TIME_STEPS.find((s) => span / s <= maxTicks) ?? TIME_STEPS[TIME_STEPS.length - 1]
    const tz = new Date(tMin).getTimezoneOffset() * MIN
    const first = Math.ceil((tMin - tz) / step) * step + tz
    const xTicks: { t: number; label: string }[] = []
    const dayFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
    let prevDay = ''
    for (let t = first; t <= tMax; t += step) {
      const day = new Date(t).toDateString()
      const label = step >= DAY || (day !== prevDay && (prevDay !== '' || span > DAY))
        ? dayFmt.format(t)
        : timeFmt.format(t)
      xTicks.push({ t, label })
      prevDay = day
    }

    return { x, y, xs, times, tMin, tMax, yTicks, paths, xTicks, clipped: dom.clipped, compact: yMax >= 10_000 }
  }, [points, plotW, plotH, locale])

  const markerX = geo && marker != null && marker >= geo.tMin && marker <= geo.tMax ? geo.x(marker) : null
  const pick = () => {
    if (onPick && geo && hover != null) onPick(geo.times[hover])
  }

  const hovered = hover != null && geo ? points[hover] : null
  const dateTimeFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    [locale],
  )

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geo) return
    const rect = e.currentTarget.getBoundingClientRect()
    setHover(nearestIndex(geo.xs, e.clientX - rect.left))
  }

  const onKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    if (!geo || points.length === 0) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const cur = hover ?? points.length - 1
      setHover(Math.max(0, Math.min(points.length - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1))))
    } else if (e.key === 'Escape') {
      setHover(null)
    } else if (e.key === 'Enter' && onPick) {
      e.preventDefault()
      pick()
    }
  }

  // Oxirgi qiymat yorliqlari bir-biriga yaqin bo'lsa — yorliqsiz (legend + tooltip yetadi)
  const ends = geo?.paths.filter((p) => p.last) ?? []
  const showEndLabels = !(ends.length === 2 && Math.abs(ends[0].last!.y - ends[1].last!.y) < 14)

  const tooltipLeft = hovered && geo
    ? Math.min(Math.max(geo.xs[hover!] + 12, 0), Math.max(0, width - 230))
    : 0

  return (
    <div className="space-y-2">
      {/* Legend — ikki seriya: har doim bor */}
      <div className="flex flex-wrap items-center gap-4 text-[11px]" style={{ color: INK_MUTED }}>
        {[{ label: askLabel, color: SERIES_COLORS.ask }, { label: bidLabel, color: SERIES_COLORS.bid }].map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden="true">
              <line x1="1" y1="2" x2="15" y2="2" stroke={s.color} strokeWidth="2" strokeLinecap="round" />
            </svg>
            {s.label}
          </span>
        ))}
      </div>

      <div
        ref={wrapRef}
        className="relative transition-opacity duration-200"
        style={{ height, opacity: dimmed ? 0.5 : 1 }}
      >
        {geo && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={ariaLabel}
            tabIndex={0}
            className={`block outline-none focus-visible:ring-1 focus-visible:ring-dark-gold/50 rounded ${
              onPick ? 'cursor-pointer' : ''}`}
            onClick={onPick ? pick : undefined}
            onPointerMove={onPointerMove}
            onPointerLeave={() => setHover(null)}
            onFocus={() => setHover(points.length - 1)}
            onBlur={() => setHover(null)}
            onKeyDown={onKeyDown}
          >
            <defs>
              <clipPath id="market-plot-clip">
                <rect x={MARGIN.left} y={MARGIN.top - 4} width={plotW + 6} height={plotH + 8} />
              </clipPath>
            </defs>

            {/* Gorizontal to'r va Y o'q belgilari */}
            {geo.yTicks.map((v) => (
              <g key={v}>
                <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={geo.y(v)} y2={geo.y(v)} stroke={GRID} strokeWidth={1} />
                <text
                  x={MARGIN.left - 8}
                  y={geo.y(v) + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fill={INK_MUTED}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatTick(v, locale, geo.compact)}
                </text>
              </g>
            ))}

            {/* Asos chizig'i va vaqt belgilari */}
            <line x1={MARGIN.left} x2={MARGIN.left + plotW} y1={MARGIN.top + plotH} y2={MARGIN.top + plotH} stroke={AXIS} strokeWidth={1} />
            {geo.xTicks.map(({ t, label }) => (
              <text key={t} x={geo.x(t)} y={height - 8} textAnchor="middle" fontSize={10} fill={INK_MUTED}>
                {label}
              </text>
            ))}

            {/* Ko'rilayotgan snapshot */}
            {markerX != null && (
              <line
                data-testid="chart-snapshot-marker"
                x1={markerX}
                x2={markerX}
                y1={MARGIN.top}
                y2={MARGIN.top + plotH}
                stroke="#e8c474"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            )}

            {/* Seriyalar */}
            <g clipPath="url(#market-plot-clip)">
              {geo.paths.map((p) => (
                <path key={p.key} d={p.d} fill="none" stroke={p.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              ))}
            </g>

            {/* Oxirgi nuqta + qiymati (selektiv yorliq) */}
            {geo.paths.map((p) => p.last && (
              <g key={`end-${p.key}`}>
                <circle cx={p.last.x} cy={p.last.y} r={4} fill={p.color} stroke={SURFACE} strokeWidth={2} />
                {showEndLabels && (
                  <text
                    x={MARGIN.left + plotW + 8}
                    y={p.last.y + 3.5}
                    fontSize={11}
                    fill={INK}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {formatPrice(p.last.v, locale)}
                  </text>
                )}
              </g>
            ))}

            {/* Crosshair */}
            {hovered && (
              <g pointerEvents="none">
                <line
                  x1={geo.xs[hover!]}
                  x2={geo.xs[hover!]}
                  y1={MARGIN.top}
                  y2={MARGIN.top + plotH}
                  stroke={INK_MUTED}
                  strokeWidth={1}
                />
                {SERIES.map(({ key, color }) => {
                  const v = hovered[key]
                  if (v == null) return null
                  const cy = Math.max(MARGIN.top, Math.min(MARGIN.top + plotH, geo.y(v)))
                  return <circle key={key} cx={geo.xs[hover!]} cy={cy} r={4} fill={color} stroke={SURFACE} strokeWidth={2} />
                })}
              </g>
            )}
          </svg>
        )}

        {/* Tooltip — qiymat oldinda, nom keyin */}
        {hovered && geo && (
          <div
            className="absolute top-1 pointer-events-none z-10 whitespace-nowrap rounded-lg border border-dark-border bg-dark-panel/95 px-3 py-2 shadow-panel"
            style={{ left: tooltipLeft }}
          >
            <div className="text-[10px] mb-1.5" style={{ color: INK_MUTED }}>
              {dateTimeFmt.format(Date.parse(hovered.capturedAt))}
              {hovered.source === 'screenshot' && ` · ${screenshotLabel}`}
            </div>
            {[
              { v: hovered.bestAsk, label: askLabel, color: SERIES_COLORS.ask },
              { v: hovered.bestBid, label: bidLabel, color: SERIES_COLORS.bid },
            ].map((r) => (
              <div key={r.label} className="flex items-center gap-2 text-xs leading-5">
                <svg width="12" height="4" aria-hidden="true">
                  <line x1="1" y1="2" x2="11" y2="2" stroke={r.color} strokeWidth="2" strokeLinecap="round" />
                </svg>
                <span className="font-semibold tabular-nums" style={{ color: INK }}>{formatPrice(r.v, locale)}</span>
                <span style={{ color: INK_MUTED }}>{r.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {geo?.clipped && (
        <p className="text-[10px]" style={{ color: INK_MUTED }}>{clippedNote}</p>
      )}
    </div>
  )
}

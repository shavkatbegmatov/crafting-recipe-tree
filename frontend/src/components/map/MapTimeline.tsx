import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, History, Pause, Play, Radio, SkipBack } from 'lucide-react'
import type { BotTrackPoint } from '../../api/map'
import Spinner from '../ui/Spinner'
import { PLAY_SPEEDS, timeAxisTicks } from '../../utils/marketTimeline'
import { activityRanges, adjacentChange, binChanges, changesUntil } from '../../utils/mapHistory'
import type { HistoryIndex } from '../../utils/mapHistory'
import { relativeTime } from '../../utils/market'

export interface TimelineBot {
  id: string
  label: string
  color: string
  points: readonly BotTrackPoint[]
}

interface Props {
  /** Tarix; `null` — hali yuklanmoqda. */
  index: HistoryIndex | null
  /** Ko'rsatilayotgan payt (unix ms); `null` — hozirgi xarita. */
  time: number | null
  onTime: (t: number) => void
  onLive: () => void
  playing: boolean
  onTogglePlay: () => void
  speed: number
  onSpeed: (speed: number) => void
  bots: readonly TimelineBot[]
  /** Tarix yoki o'sha paytdagi hujayralar yuklanmoqda. */
  loading: boolean
  locale: string
}

const BARS_H = 30
const LANE_H = 4
const MAX_LANES = 6

/**
 * Xarita vaqt shkalasi: ustunlar — chunk o'zgarishlari soni, pastida — botlar harakatlangan
 * oraliqlar. Bosish/surish bilan xarita va botlar o'sha paytdagidek ko'rsatiladi; o'ynatish —
 * davr bir daqiqada (1×) o'tadi.
 */
export default function MapTimeline({
  index, time, onTime, onLive, playing, onTogglePlay, speed, onSpeed, bots, loading, locale,
}: Props) {
  const { t } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hoverX, setHoverX] = useState<number | null>(null)
  const dragging = useRef(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const t0 = index?.from ?? 0
  const t1 = index?.to ?? 0
  const span = Math.max(1, t1 - t0)
  const live = time == null
  const x = (tm: number) => ((tm - t0) / span) * width
  const timeAt = (px: number) => Math.min(t1, Math.max(t0, t0 + (px / Math.max(1, width)) * span))

  const bins = useMemo(() => (index ? binChanges(index.changes, t0, t1, width) : []), [index, t0, t1, width])
  const maxCount = useMemo(() => bins.reduce((m, b) => Math.max(m, b.count), 0), [bins])
  const ticks = useMemo(() => timeAxisTicks(t0, t1, width, locale), [t0, t1, width, locale])
  const lanes = useMemo(() => bots.slice(0, MAX_LANES).map((b) => ({
    ...b,
    ranges: activityRanges(b.points, t0, t1, width, Math.max(5 * 60_000, (span / Math.max(1, width)) * 6)),
  })), [bots, t0, t1, width, span])
  const svgH = BARS_H + (lanes.length ? lanes.length * LANE_H + 3 : 0)

  const fullFmt = useMemo(() => new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }), [locale])
  const shortFmt = useMemo(() => new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }), [locale])

  const shownT = time ?? t1
  const total = index?.changes.length ?? 0
  const done = index ? (live ? total : changesUntil(index, shownT)) : 0
  const selX = !live && index ? x(shownT) : null
  // tarix yozila boshlagunga qadar — chiziqcha bilan: u yerda xarita eng erta ma'lum holatida
  const sinceX = index && index.since > t0 ? Math.min(width, x(index.since)) : 0
  const beforeSince = !!index && !live && shownT < index.since
  const hatchId = useId()

  const localX = (clientX: number) => {
    const r = wrapRef.current?.getBoundingClientRect()
    return r ? clientX - r.left : 0
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !index) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    e.currentTarget.focus()
    dragging.current = true
    onTime(timeAt(localX(e.clientX)))
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const px = localX(e.clientX)
    setHoverX(px)
    if (dragging.current && index) onTime(timeAt(px))
  }

  const onPointerUp = () => {
    dragging.current = false
  }

  const stepBy = (fraction: number) => {
    if (!index) return
    const next = shownT + span * fraction
    if (next >= t1) onLive()
    else onTime(Math.max(t0, next))
  }

  const jump = (dir: -1 | 1) => {
    if (!index) return
    const c = adjacentChange(index, shownT, dir)
    if (c != null) onTime(c)
    else if (dir < 0) onTime(t0)
    else onLive()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowLeft': stepBy(e.shiftKey ? -0.1 : -0.01); break
      case 'ArrowRight': stepBy(e.shiftKey ? 0.1 : 0.01); break
      case 'PageUp': jump(-1); break
      case 'PageDown': jump(1); break
      case 'Home': if (index) onTime(t0); break
      case 'End': onLive(); break
      case 'Escape': onLive(); break
      case ' ': onTogglePlay(); break
      default: return
    }
    e.preventDefault()
  }

  const hoverT = hoverX != null && index ? timeAt(hoverX) : null
  const hoverBin = hoverX != null ? bins.find((b) => hoverX >= b.x - 1 && hoverX <= b.x + 3) : undefined
  const tipLeft = hoverX != null ? Math.min(Math.max(hoverX - 80, 0), Math.max(0, width - 160)) : 0

  const btn = `w-7 h-7 flex items-center justify-center rounded-md border border-dark-border bg-dark-bg
    text-skin-muted hover:text-dark-gold hover:border-dark-border-hover transition-colors
    disabled:opacity-40 disabled:pointer-events-none`
  const atStart = !live && shownT <= t0

  return (
    <div className="panel px-3 pt-2.5 pb-2 space-y-2" data-testid="map-timeline">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => index && onTime(t0)} disabled={!index || atStart}
            title={t('map.timeline.start')} aria-label={t('map.timeline.start')}>
            <SkipBack size={13} />
          </button>
          <button type="button" className={btn} onClick={() => jump(-1)} disabled={!index || atStart}
            title={`${t('map.timeline.prevChange')} (PgUp)`} aria-label={t('map.timeline.prevChange')}>
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!index}
            aria-pressed={playing}
            title={`${t(playing ? 'map.timeline.pause' : 'map.timeline.play')} (${t('market.timeline.space')})`}
            aria-label={t(playing ? 'map.timeline.pause' : 'map.timeline.play')}
            className={`${btn} ${playing ? '!text-dark-gold !border-dark-gold/50 bg-dark-gold/10' : ''}`}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button type="button" className={btn} onClick={() => jump(1)} disabled={!index || live}
            title={`${t('map.timeline.nextChange')} (PgDn)`} aria-label={t('map.timeline.nextChange')}>
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-skin-muted"
          data-testid="map-timeline-info" aria-live={playing ? 'off' : 'polite'}>
          <History size={13} className="text-dark-gold shrink-0" aria-hidden="true" />
          {!index ? (
            <span>{t('map.loading')}</span>
          ) : live ? (
            <span className="text-xs text-skin-base">{t('map.timeline.liveNow')}</span>
          ) : (
            <>
              <span className="text-xs text-skin-base font-medium tabular-nums">{fullFmt.format(shownT)}</span>
              <span>({relativeTime(new Date(shownT).toISOString(), locale)})</span>
            </>
          )}
          {index && (
            <>
              <span>·</span>
              <span className="tabular-nums" title={t('map.timeline.changesHint')}>
                {t('map.timeline.changes', { n: done, total })}
              </span>
            </>
          )}
          {loading && <Spinner className="!w-3 !h-3 !border" />}
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <div className="flex items-center rounded-md border border-dark-border overflow-hidden" role="group"
            aria-label={t('map.timeline.speed')} title={t('map.timeline.speed')}>
            {PLAY_SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSpeed(s)}
                aria-pressed={speed === s}
                className={`text-[11px] px-1.5 py-1 tabular-nums transition-colors ${
                  speed === s ? 'bg-dark-gold/20 text-dark-gold' : 'bg-dark-bg text-skin-muted hover:text-skin-base'
                }`}
              >
                {s}×
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onLive}
            aria-pressed={live}
            title={t('map.timeline.liveHint')}
            className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border transition-colors ${
              live
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-dark-gold/15 text-dark-gold border-dark-gold/40 hover:bg-dark-gold/25'
            }`}
          >
            <Radio size={12} /> {t('map.timeline.live')}
          </button>
        </div>
      </div>

      <div
        ref={wrapRef}
        role="slider"
        tabIndex={0}
        aria-label={t('map.timeline.aria')}
        aria-valuemin={t0}
        aria-valuemax={t1}
        aria-valuenow={shownT}
        aria-valuetext={index ? (live ? t('map.timeline.liveNow') : fullFmt.format(shownT)) : undefined}
        title={t('map.timeline.keysHint')}
        className="relative select-none touch-none cursor-pointer outline-none rounded
          focus-visible:ring-1 focus-visible:ring-dark-gold/50"
        style={{ height: svgH }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHoverX(null)}
        onKeyDown={onKeyDown}
      >
        {width > 0 && (
          <svg width={width} height={svgH} className="block" aria-hidden="true">
            {sinceX > 0 && (
              <>
                <defs>
                  <pattern id={hatchId} width={6} height={6} patternUnits="userSpaceOnUse"
                    patternTransform="rotate(45)">
                    <line x1={0} y1={0} x2={0} y2={6} stroke="#3a3228" strokeWidth={2} />
                  </pattern>
                </defs>
                <rect data-testid="map-timeline-before" x={0} y={0} width={sinceX} height={BARS_H - 1}
                  fill={`url(#${hatchId})`} />
              </>
            )}
            <line x1={0} x2={width} y1={BARS_H - 0.5} y2={BARS_H - 0.5} stroke="#3a3228" strokeWidth={1} />
            {bins.map((b) => {
              const h = Math.max(3, (0.25 + 0.75 * Math.sqrt(b.count / Math.max(1, maxCount))) * (BARS_H - 5))
              const future = selX != null && b.x > selX + 1
              return (
                <rect key={b.x} x={b.x} y={BARS_H - 1 - h} width={2} height={h} rx={1} fill="#c8a050"
                  opacity={future ? 0.35 : 0.85} />
              )
            })}
            {lanes.map((lane, i) => (
              <g key={lane.id} data-testid="map-timeline-lane">
                {lane.ranges.map(([a, b]) => (
                  <rect key={a} x={a} y={BARS_H + 3 + i * LANE_H} width={Math.max(1.5, b - a)} height={LANE_H - 1.5}
                    rx={1} fill={lane.color} opacity={selX != null && a > selX ? 0.3 : 0.8} />
                ))}
              </g>
            ))}
            {hoverX != null && (
              <line x1={hoverX} x2={hoverX} y1={0} y2={svgH} stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
            )}
            {selX != null && (
              <g data-testid="map-timeline-marker">
                <line x1={selX} x2={selX} y1={4} y2={svgH} stroke="#e8c474" strokeWidth={2} />
                <circle cx={selX} cy={5} r={4} fill="#e8c474" stroke="#141210" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {hoverT != null && (
          <div
            className="absolute bottom-full mb-1 pointer-events-none z-10 whitespace-nowrap rounded-md border
              border-dark-border bg-dark-panel/95 px-2 py-1 text-[11px] shadow-panel"
            style={{ left: tipLeft }}
          >
            <div className="text-skin-base tabular-nums">{shortFmt.format(hoverT)}</div>
            {hoverBin && (
              <div className="text-skin-muted">{t('map.timeline.binChanges', { count: hoverBin.count })}</div>
            )}
            {index && hoverT < index.since && (
              <div className="text-skin-dark">{t('map.timeline.notRecorded')}</div>
            )}
          </div>
        )}
      </div>

      <div className="relative h-3 text-[10px] text-skin-dark" aria-hidden="true">
        {ticks.filter(({ t: tm }) => x(tm) >= 18 && x(tm) <= width - 18).map(({ t: tm, label }) => (
          <span key={tm} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: x(tm) }}>{label}</span>
        ))}
      </div>

      {beforeSince && index && (
        <p className="text-[10px] text-amber-200/80" data-testid="map-timeline-before-note">
          {t('map.timeline.beforeSince', { time: shortFmt.format(index.since) })}
        </p>
      )}
      {(index?.truncated || lanes.length < bots.length) && (
        <p className="text-[10px] text-skin-dark">
          {index?.truncated && t('map.timeline.truncated')}
          {index?.truncated && lanes.length < bots.length && ' · '}
          {lanes.length < bots.length && t('map.timeline.moreBots', { count: bots.length - lanes.length })}
        </p>
      )}
    </div>
  )
}

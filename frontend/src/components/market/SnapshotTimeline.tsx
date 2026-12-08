import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronLeft, ChevronRight, History, Pause, Play, Radio, SkipBack,
} from 'lucide-react'
import Spinner from '../ui/Spinner'
import {
  PLAY_SPEEDS, barShare, binSnapshots, durationParts, nearestSnapshot, timeAxisTicks,
} from '../../utils/marketTimeline'
import type { SnapshotRef } from '../../utils/marketTimeline'

interface Props {
  refs: readonly SnapshotRef[]
  /** Shkala chegaralari (unix ms): davr boshi va hozir. */
  from: number
  to: number
  /** Tanlangan snapshot indeksi (`refs` ichida); -1 — davrdan tashqarida. */
  selected: number
  /** Joriy narxlar ko'rinmoqda (tarix emas). */
  live: boolean
  onSelect: (index: number) => void
  onLive: () => void
  playing: boolean
  onTogglePlay: () => void
  speed: number
  onSpeed: (speed: number) => void
  /** Tanlangan snapshot hali yuklanmoqda. */
  loading: boolean
  truncated: boolean
  locale: string
}

const BAR_H = 40
/** Surish paytida tanlov shuncha kutib yuboriladi — har piksel uchun so'rov ketmasin. */
const DRAG_COMMIT_MS = 120

/**
 * Snapshotlar lentasi: har ustun — bitta yoki bir nechta snapshot, balandligi — nechta item narxi
 * o'zgargani. Bosish yoki surish bilan o'sha paytdagi narxlar ochiladi; tugmalar va klaviatura
 * bilan qo'shni snapshotlarga o'tiladi, ijro — snapshotlar ketma-ket ko'rsatiladi.
 */
export default function SnapshotTimeline({
  refs, from, to, selected, live, onSelect, onLive, playing, onTogglePlay, speed, onSpeed, loading,
  truncated, locale,
}: Props) {
  const { t } = useTranslation()
  const wrapRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const dragging = useRef(false)
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    setWidth(el.clientWidth)
    const ro = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Tanlov tashqaridan o'zgarsa (tugma, ijro) — surish ko'rinishi tozalanadi
  useEffect(() => setPreview(null), [selected])
  useEffect(() => () => {
    if (commitTimer.current) clearTimeout(commitTimer.current)
  }, [])

  const t0 = Math.min(from, refs[0]?.t ?? from)
  const t1 = Math.max(to, refs[refs.length - 1]?.t ?? to)
  const x = (tm: number) => (t1 > t0 ? ((tm - t0) / (t1 - t0)) * width : 0)

  const maxChanged = useMemo(() => refs.reduce((m, r) => Math.max(m, r.changed), 0), [refs])
  const bins = useMemo(() => binSnapshots(refs, t0, t1, width), [refs, t0, t1, width])
  const ticks = useMemo(() => timeAxisTicks(t0, t1, width, locale), [t0, t1, width, locale])

  const shown = preview ?? selected
  const cur = shown >= 0 ? refs[shown] : undefined
  const last = refs.length - 1
  const selX = cur ? x(cur.t) : null

  const fullFmt = useMemo(() => new Intl.DateTimeFormat(locale, {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }), [locale])
  const shortFmt = useMemo(() => new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }), [locale])

  /** Snapshotda nima o'zgargani: narxlar va/yoki faqat order'lar hajmi. */
  const changeText = (r: SnapshotRef) => {
    const parts: string[] = []
    if (r.changed > 0) parts.push(t('market.timeline.changed', { count: r.changed }))
    if (r.volumes > 0) parts.push(t('market.timeline.volumes', { count: r.volumes }))
    return parts.length ? parts.join(' · ') : t('market.timeline.noChanges')
  }

  const durText = (ms: number) => {
    const d = durationParts(ms)
    return t(`market.timeline.dur.${d.unit}`, { n: new Intl.NumberFormat(locale).format(d.n) })
  }

  const indexAt = (clientX: number) => {
    const el = wrapRef.current
    if (!el || refs.length === 0) return -1
    const r = el.getBoundingClientRect()
    return nearestSnapshot(refs, t0 + ((clientX - r.left) / Math.max(1, r.width)) * (t1 - t0))
  }

  const commit = (i: number) => {
    if (commitTimer.current) clearTimeout(commitTimer.current)
    commitTimer.current = null
    if (i >= 0 && i !== selected) onSelect(i)
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    e.currentTarget.focus()
    dragging.current = true
    const i = indexAt(e.clientX)
    if (i >= 0) setPreview(i)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const i = indexAt(e.clientX)
    setHover(i >= 0 ? i : null)
    if (!dragging.current || i < 0) return
    setPreview(i)
    if (commitTimer.current) clearTimeout(commitTimer.current)
    commitTimer.current = setTimeout(() => commit(i), DRAG_COMMIT_MS)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    dragging.current = false
    commit(indexAt(e.clientX))
  }

  const step = (delta: number) => {
    if (refs.length === 0) return
    const base = shown >= 0 ? shown : last
    commit(Math.max(0, Math.min(last, base + delta)))
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = e.shiftKey ? 10 : 1
    switch (e.key) {
      case 'ArrowLeft': step(-big); break
      case 'ArrowRight': step(big); break
      case 'PageUp': step(-10); break
      case 'PageDown': step(10); break
      case 'Home': commit(0); break
      case 'End': onLive(); break
      case ' ': onTogglePlay(); break
      case 'Escape': onLive(); break
      default: return
    }
    e.preventDefault()
  }

  const hoverRef = hover != null ? refs[hover] : undefined
  const tipLeft = hoverRef ? Math.min(Math.max(x(hoverRef.t) - 90, 0), Math.max(0, width - 180)) : 0

  const btn = `w-7 h-7 flex items-center justify-center rounded-md border border-dark-border bg-dark-bg
    text-skin-muted hover:text-dark-gold hover:border-dark-border-hover transition-colors
    disabled:opacity-40 disabled:pointer-events-none`

  return (
    <div className="panel px-3 pt-2.5 pb-2 space-y-2" data-testid="snapshot-timeline">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-1">
          <button type="button" className={btn} onClick={() => commit(0)} disabled={refs.length === 0 || shown === 0}
            title={t('market.timeline.first')} aria-label={t('market.timeline.first')}>
            <SkipBack size={13} />
          </button>
          <button type="button" className={btn} onClick={() => step(-1)} disabled={refs.length === 0 || shown === 0}
            title={`${t('market.timeline.prev')} (←)`} aria-label={t('market.timeline.prev')}>
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={refs.length < 2}
            aria-pressed={playing}
            title={`${t(playing ? 'market.timeline.pause' : 'market.timeline.play')} (${t('market.timeline.space')})`}
            aria-label={t(playing ? 'market.timeline.pause' : 'market.timeline.play')}
            className={`${btn} ${playing ? '!text-dark-gold !border-dark-gold/50 bg-dark-gold/10' : ''}`}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button type="button" className={btn} onClick={() => step(1)} disabled={refs.length === 0 || shown >= last || live}
            title={`${t('market.timeline.next')} (→)`} aria-label={t('market.timeline.next')}>
            <ChevronRight size={15} />
          </button>
        </div>

        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-skin-muted"
          data-testid="snapshot-timeline-info" aria-live="polite">
          <History size={13} className="text-dark-gold shrink-0" aria-hidden="true" />
          {cur ? (
            <>
              <span className="text-xs text-skin-base font-medium tabular-nums">{fullFmt.format(cur.t)}</span>
              <span className="tabular-nums">{t('market.timeline.position', { n: shown + 1, total: refs.length })}</span>
              <span>·</span>
              <span className={cur.changed > 0 ? 'text-skin-base' : ''}>
                {changeText(cur)}
              </span>
              {shown < last ? (
                <>
                  <span>·</span>
                  <span>{t('market.timeline.validFor', { dur: durText(refs[shown + 1].t - cur.t) })}</span>
                </>
              ) : live && (
                <>
                  <span>·</span>
                  <span>{t('market.timeline.validNow')}</span>
                </>
              )}
              {cur.screenshot && (
                <span className="text-[10px] px-1 py-px rounded border border-dark-border text-skin-dark">
                  {t('market.sourceScreenshot')}
                </span>
              )}
            </>
          ) : refs.length === 0 ? (
            <span>{t('market.timeline.empty')}</span>
          ) : (
            <span>{t('market.timeline.outOfRange')}</span>
          )}
          {loading && <Spinner className="!w-3 !h-3 !border" />}
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <div className="flex items-center rounded-md border border-dark-border overflow-hidden" role="group"
            aria-label={t('market.timeline.speed')} title={t('market.timeline.speed')}>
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
            title={t('market.timeline.liveHint')}
            className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border transition-colors ${
              live
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-dark-gold/15 text-dark-gold border-dark-gold/40 hover:bg-dark-gold/25'
            }`}
          >
            <Radio size={12} /> {t('market.timeline.live')}
          </button>
        </div>
      </div>

      <div
        ref={wrapRef}
        role="slider"
        tabIndex={0}
        aria-label={t('market.timeline.aria')}
        aria-valuemin={refs.length ? 1 : 0}
        aria-valuemax={refs.length}
        aria-valuenow={shown + 1}
        aria-valuetext={cur
          ? `${shortFmt.format(cur.t)}, ${changeText(cur)}`
          : undefined}
        title={t('market.timeline.keysHint')}
        className="relative select-none touch-none cursor-pointer outline-none rounded
          focus-visible:ring-1 focus-visible:ring-dark-gold/50"
        style={{ height: BAR_H }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKeyDown}
      >
        {width > 0 && (
          <svg width={width} height={BAR_H} className="block" aria-hidden="true">
            <line x1={0} x2={width} y1={BAR_H - 0.5} y2={BAR_H - 0.5} stroke="#3a3228" strokeWidth={1} />
            {bins.map((b) => {
              const h = Math.max(3, barShare(b.max, maxChanged, b.volumes) * (BAR_H - 6))
              const future = selX != null && !live && b.x > selX + 1
              // narx o'zgargan — oltin, faqat hajm — och kulrang, hech narsa — xira
              return (
                <rect
                  key={b.x}
                  x={b.x}
                  y={BAR_H - 1 - h}
                  width={2}
                  height={h}
                  rx={1}
                  fill={b.max > 0 ? '#c8a050' : '#b8a888'}
                  opacity={(b.max > 0 ? 0.9 : b.volumes ? 0.55 : 0.3) * (future ? 0.45 : 1)}
                />
              )
            })}
            {hoverRef && (
              <line x1={x(hoverRef.t) + 1} x2={x(hoverRef.t) + 1} y1={0} y2={BAR_H}
                stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
            )}
            {selX != null && (
              <g data-testid="snapshot-timeline-marker">
                <line x1={selX + 1} x2={selX + 1} y1={4} y2={BAR_H} stroke="#e8c474" strokeWidth={2} />
                <circle cx={selX + 1} cy={5} r={4} fill="#e8c474" stroke="#141210" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {hoverRef && (
          <div
            className="absolute bottom-full mb-1 pointer-events-none z-10 whitespace-nowrap rounded-md border
              border-dark-border bg-dark-panel/95 px-2 py-1 text-[11px] shadow-panel"
            style={{ left: tipLeft }}
          >
            <div className="text-skin-base tabular-nums">{shortFmt.format(hoverRef.t)}</div>
            <div className="text-skin-muted">
              {changeText(hoverRef)}
              {' · '}
              {t('market.itemsCount', { count: hoverRef.items })}
            </div>
          </div>
        )}
      </div>

      <div className="relative h-3 text-[10px] text-skin-dark" aria-hidden="true">
        {/* chetdagi belgi yarmi kesilib qolmasin */}
        {ticks.filter(({ t: tm }) => x(tm) >= 18 && x(tm) <= width - 18).map(({ t: tm, label }) => (
          <span key={tm} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: x(tm) }}>{label}</span>
        ))}
      </div>

      {truncated && (
        <p className="text-[10px] text-skin-dark">{t('market.timeline.truncated', { count: refs.length })}</p>
      )}
    </div>
  )
}

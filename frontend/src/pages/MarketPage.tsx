import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowLeft, CandlestickChart, Coins, ExternalLink, History, LogIn, Radio, Route, Search, Table2, LineChart,
  ListFilter,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useLocalizedField } from '../hooks/useLanguage'
import {
  marketSnapshotQuery, useMarketBases, useMarketHistory, useMarketLatest, useMarketSnapshot, useMarketTimeline,
  usePrefetchSnapshots,
} from '../hooks/useMarket'
import { useNow } from '../hooks/useNow'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import ChangeCell from '../components/market/ChangeCell'
import PriceHistoryChart, { SERIES_COLORS } from '../components/market/PriceHistoryChart'
import MarketRecorderPanel from '../components/market/MarketRecorderPanel'
import PriceMoversPanel from '../components/market/PriceMoversPanel'
import MyPriceAlerts from '../components/market/MyPriceAlerts'
import SnapshotTimeline from '../components/market/SnapshotTimeline'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import Spinner from '../components/ui/Spinner'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'
import {
  formatKg, formatPrice, formatSigned, humanizeCode, intlLocale, isLive, laterIso, percentChange, relativeTime,
} from '../utils/market'
import { PLAY_STEP_MS, diffItems, diffOrders, nearestSnapshot, parseTimeline } from '../utils/marketTimeline'
import type { Direction, ItemDiff } from '../utils/marketTimeline'

const PERIODS = [1, 7, 30, 90]
const BOOK_ROWS = 10

/**
 * ERZ o'yini market narxlari: recorder yig'gan order kitobidan oxirgi narxlar,
 * tanlangan item narx tarixi va order kitobi.
 */
export default function MarketPage() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { user, isAdmin } = useAuth()
  // Recorder tokeni: admin yoki admin ruxsat bergan foydalanuvchi (profil kelguncha — rol bo'yicha)
  const canRecord = isAdmin || !!user?.marketRecorder
  const contentWidth = useContentWidth()
  const goBack = useGoBack('/')
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [tableView, setTableView] = useState(false)
  // "Онлайн" belgisi tasdiq kelmay qolsa o'zi o'chsin
  const now = useNow(10_000)

  const bases = useMarketBases(!!user)
  const baseId = params.get('base') ?? bases.data?.[0]?.id ?? null
  const daysParam = Number(params.get('days'))
  const days = PERIODS.includes(daysParam) ? daysParam : 7
  // ?at=<snapshot id> — o'tgan snapshot (tarix rejimi); yo'q bo'lsa — joriy narxlar
  const atParam = Number(params.get('at'))
  const atId = Number.isSafeInteger(atParam) && atParam > 0 ? atParam : null
  const historical = atId != null
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [onlyChanged, setOnlyChanged] = useState(false)

  const latest = useMarketLatest(user ? baseId : null)
  const past = useMarketSnapshot(user ? atId : null)
  const timeline = useMarketTimeline(user ? baseId : null, days)
  // Hab almashganda oldingi habning shkalasi (placeholder) ishlatilmasin
  const refs = useMemo(
    () => parseTimeline(timeline.data?.baseId === baseId ? timeline.data.snapshots : undefined),
    [timeline.data, baseId],
  )
  const indexById = useMemo(() => new Map(refs.map((r, i) => [r.id, i])), [refs])

  const snap = historical ? past.data : latest.data
  // Boshqa snapshotga o'tilganda yangisi kelguncha eskisi xira turadi
  const snapLoading = historical && (past.isLoading || past.data?.snapshotId !== atId)
  const selIdx = historical ? indexById.get(atId) ?? -1 : refs.length - 1
  const curIdx = snap?.snapshotId != null ? indexById.get(snap.snapshotId) ?? -1 : -1

  // Farq — shkaladagi oldingi snapshotga nisbatan (joriy narxlarda ham: "hozirgina nima o'zgardi")
  const prevId = curIdx > 0 ? refs[curIdx - 1].id : null
  const prevQuery = useQuery({ ...marketSnapshotQuery(prevId ?? 0), enabled: !!user && prevId != null })
  const prevSnap = prevId != null && prevQuery.data?.snapshotId === prevId ? prevQuery.data : undefined
  const diff = useMemo(
    () => (snap && prevSnap && !snapLoading ? diffItems(snap.items, prevSnap.items) : null),
    [snap, prevSnap, snapLoading],
  )
  // Qo'shni snapshotlar oldindan — o'tish va ijro darhol bo'lsin
  usePrefetchSnapshots(historical && selIdx >= 0
    ? [refs[selIdx - 1]?.id, refs[selIdx + 1]?.id, playing ? refs[selIdx + 2]?.id : undefined]
    : [])

  const items = useMemo(() => snap?.items ?? [], [snap])
  const itemCode = params.get('item') && items.some((i) => i.code === params.get('item'))
    ? params.get('item')
    : items[0]?.code ?? null
  const selected = items.find((i) => i.code === itemCode) ?? null
  const selectedPrev = selected ? prevSnap?.items.find((i) => i.code === selected.code) : undefined
  const selectedDiff = selected ? diff?.changed.get(selected.code) : undefined
  // Bloklar, modullar o'yinda dona bilan sanaladi; xomashyo va materiallar — kg
  const qtyUnit = selected?.pieces ? t('market.pcs') : t('market.kg')
  const history = useMarketHistory(user ? baseId : null, itemCode, days)

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value == null) next.delete(key)
    else next.set(key, value)
    if (key === 'base') {
      next.delete('item')
      next.delete('at')
    }
    setParams(next, { replace: true })
  }

  const goLive = useCallback(() => setParams((p) => {
    p.delete('at')
    return p
  }, { replace: true }), [setParams])

  /** Shkaladagi snapshotni ochish; eng oxirgisi — joriy narxlarning o'zi. */
  const selectIndex = useCallback((i: number) => {
    const r = refs[i]
    if (!r) return
    if (i === refs.length - 1) goLive()
    else setParams((p) => {
      p.set('at', String(r.id))
      return p
    }, { replace: true })
  }, [refs, goLive, setParams])

  const stepBy = useCallback((delta: number) => {
    if (refs.length === 0) return
    const from = historical && selIdx >= 0 ? selIdx : refs.length - 1
    selectIndex(Math.max(0, Math.min(refs.length - 1, from + delta)))
  }, [refs.length, historical, selIdx, selectIndex])

  const stopAndGoLive = useCallback(() => {
    setPlaying(false)
    goLive()
  }, [goLive])

  // Hab almashsa ijro to'xtaydi
  useEffect(() => setPlaying(false), [baseId])

  // Ijro: joriy snapshot yuklangach keyingisiga o'tadi; oxirida — joriy narxlar
  useEffect(() => {
    if (!playing) return
    if (refs.length < 2) {
      setPlaying(false)
      return
    }
    if (!historical) {
      selectIndex(0)
      return
    }
    if (snapLoading) return
    const id = setTimeout(() => {
      if (selIdx < 0 || selIdx >= refs.length - 2) {
        setPlaying(false)
        goLive()
      } else {
        selectIndex(selIdx + 1)
      }
    }, PLAY_STEP_MS / speed)
    return () => clearTimeout(id)
  }, [playing, refs.length, historical, snapLoading, selIdx, speed, selectIndex, goLive])

  // ← → — qo'shni snapshot (fokus sahifada yoki shkala tugmalarida), Esc — joriy narxlar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const el = document.activeElement
      if (el && el !== document.body && !el.closest('[data-testid="snapshot-timeline"]')) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        stepBy((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1))
      } else if (e.key === 'Escape' && historical) {
        stopAndGoLive()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stepBy, historical, stopAndGoLive])

  const nameOf = (it: MarketItemPrice) => (it.itemId && getField(it, 'name')) || humanizeCode(it.code)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = onlyChanged && diff ? items.filter((it) => diff.changed.has(it.code)) : items
    if (!q) return base
    return base.filter((it) => nameOf(it).toLowerCase().includes(q) || it.code.toLowerCase().includes(q))
    // nameOf getField'ga bog'liq — til almashsa qayta hisoblanadi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, getField, onlyChanged, diff])

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <CandlestickChart size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('market.loginRequired')}</p>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg
            bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
        >
          <LogIn size={13} /> {t('auth.login')}
        </Link>
      </div>
    )
  }

  const noBases = bases.isSuccess && bases.data.length === 0
  const snapSeenAt = laterIso(snap?.seenAt, snap?.capturedAt)
  const snapLive = isLive(snapSeenAt, now)

  /** Tanlangan item narxi oldingi snapshotga nisbatan o'zgargan bo'lsa — "было ..." izohi. */
  const tileDelta = (d: ItemDiff | undefined, side: 'ask' | 'bid') => {
    if (!d || d.isNew || !selected) return null
    const prev = side === 'ask' ? d.prevAsk : d.prevBid
    const cur = side === 'ask' ? selected.bestAsk : selected.bestBid
    if (prev == null ? cur == null : cur != null && Math.abs(cur - prev) < 1e-9) return null
    return { dir: side === 'ask' ? d.ask : d.bid, text: t('market.timeline.was', { price: formatPrice(prev, locale) }) }
  }

  /** Hajm oldingi snapshotga nisbatan o'zgargan bo'lsa — " (+1 200)". */
  const volumeDelta = (cur: number | null, prev: number | null | undefined) => {
    if (prev === undefined || cur == null || prev == null || Math.abs(cur - prev) < 1e-9) return ''
    return ` (${formatSigned(cur - prev, locale)})`
  }

  return (
    <div className={`space-y-4 ${contentWidth}`}>
      <button
        type="button"
        onClick={goBack}
        className="text-skin-muted hover:text-skin-base text-sm flex items-center gap-1 transition-colors"
      >
        <ArrowLeft size={14} /> {t('common.back')}
      </button>

      <div>
        <h1 className="text-xl font-display tracking-wide text-skin-base flex items-center gap-2">
          <CandlestickChart size={18} className="text-dark-gold" />
          {t('market.title')}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('market.subtitle')}</p>
        <div className="flex flex-wrap gap-x-4 mt-1.5">
          <Link
            to={baseId ? `/profit?base=${encodeURIComponent(baseId)}` : '/profit'}
            className="inline-flex items-center gap-1 text-[11px] text-skin-muted hover:text-dark-gold"
          >
            <Coins size={12} /> {t('profit.title')}
          </Link>
          <Link
            to="/trade"
            className="inline-flex items-center gap-1 text-[11px] text-skin-muted hover:text-dark-gold"
          >
            <Route size={12} /> {t('trade.title')}
          </Link>
        </div>
      </div>

      {user && (
        <MarketRecorderPanel
          defaultOpen={noBases && canRecord}
          canRecord={canRecord}
          isAdmin={isAdmin}
          username={user.username}
        />
      )}

      {bases.isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : bases.isError ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : noBases ? (
        <div className="panel py-12 text-center text-sm text-skin-dark">{t('market.noData')}</div>
      ) : (
        <>
          {/* Filtrlar — bitta qator, hamma narsadan yuqorida */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-skin-muted mr-1">{t('market.base')}</span>
              {bases.data?.map((b) => {
                const live = isLive(laterIso(b.lastSeenAt, b.lastCapturedAt), now)
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setParam('base', b.id)}
                    title={live ? `${t('market.liveHint')} · ${b.id}` : b.id}
                    data-live={live || undefined}
                    className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border transition-colors ${
                      b.id === baseId
                        ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                        : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
                    }`}
                  >
                    {live && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />}
                    {b.name || b.id.slice(0, 8)}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-skin-muted mr-1">{t('market.period')}</span>
              {PERIODS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setParam('days', String(d))}
                  className={`text-xs px-2 py-1 rounded-md border transition-colors ${
                    d === days
                      ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                      : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
                  }`}
                >
                  {t('market.periodDays', { count: d })}
                </button>
              ))}
            </div>
            <div className="ml-auto flex items-center gap-2 w-full sm:w-auto">
              {diff && (diff.changed.size > 0 || onlyChanged) && (
                <button
                  type="button"
                  onClick={() => setOnlyChanged((v) => !v)}
                  aria-pressed={onlyChanged}
                  title={t('market.timeline.onlyChangedHint', {
                    time: prevSnap?.capturedAt ? new Date(prevSnap.capturedAt).toLocaleString(locale) : '',
                  })}
                  className={`shrink-0 inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md border transition-colors ${
                    onlyChanged
                      ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                      : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
                  }`}
                >
                  <ListFilter size={12} /> {t('market.timeline.onlyChanged', { count: diff.changed.size })}
                </button>
              )}
              <label className="relative w-full sm:w-56">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-skin-dark" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('market.search')}
                  className="w-full bg-dark-bg border border-dark-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-skin-base
                    placeholder:text-skin-dark focus:outline-none focus:border-dark-gold/50"
                />
              </label>
            </div>
          </div>

          {/* Snapshotlar lentasi: tarixni ko'rish */}
          {baseId && (
            <SnapshotTimeline
              refs={refs}
              from={timeline.data ? Date.parse(timeline.data.from) : now - days * 86_400_000}
              to={now}
              selected={selIdx}
              live={!historical}
              onSelect={selectIndex}
              onLive={stopAndGoLive}
              playing={playing}
              onTogglePlay={() => setPlaying((p) => !p)}
              speed={speed}
              onSpeed={setSpeed}
              loading={snapLoading || timeline.isLoading}
              truncated={!!timeline.data?.truncated}
              locale={locale}
            />
          )}

          {historical && snap?.capturedAt ? (
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10
                px-3 py-1.5 text-[11px] text-amber-200"
              data-testid="market-history-banner"
            >
              <History size={13} className="shrink-0" aria-hidden="true" />
              <span className="font-medium">
                {t('market.timeline.banner', { time: new Date(snap.capturedAt).toLocaleString(locale) })}
              </span>
              <span className="text-amber-200/70">({relativeTime(snap.capturedAt, locale)})</span>
              <span className="text-amber-200/70">
                · {snap.source === 'screenshot' ? t('market.sourceScreenshot') : t('market.sourceCapture')}
                {' · '}
                {t('market.itemsCount', { count: snap.items.length })}
              </span>
              <button
                type="button"
                onClick={stopAndGoLive}
                className="ml-auto inline-flex items-center gap-1 rounded-md border border-amber-400/40 px-2 py-0.5
                  text-amber-100 hover:bg-amber-400/15 transition-colors"
              >
                <Radio size={11} /> {t('market.timeline.backToLive')}
              </button>
            </div>
          ) : snap?.capturedAt && (
            <p className="text-[11px] text-skin-muted" data-testid="market-updated">
              {snapLive && (
                <>
                  <span className="inline-flex items-center gap-1 text-emerald-400 font-medium" title={t('market.liveHint')}>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                    {t('market.live')}
                  </span>
                  {' · '}
                </>
              )}
              {t('market.updated', {
                // Render paytidagi soat: `now` 10 s da bir yangilanadi va yangi narxdan orqada qolib,
                // "через 3 секунды" chiqarardi
                ago: relativeTime(snapSeenAt ?? snap.capturedAt, locale),
                time: new Date(snapSeenAt ?? snap.capturedAt).toLocaleString(locale),
              })}
              {snapSeenAt && Date.parse(snapSeenAt) - Date.parse(snap.capturedAt) >= 60_000 && (
                <>
                  {' · '}
                  {t('market.unchangedSince', { time: new Date(snap.capturedAt).toLocaleString(locale) })}
                </>
              )}
              {' · '}
              {snap.source === 'screenshot' ? t('market.sourceScreenshot') : t('market.sourceCapture')}
              {' · '}
              {t('market.itemsCount', { count: snap.items.length })}
              {' · '}
              {t('market.snapshots', { count: snap.base.snapshotCount })}
            </p>
          )}

          {(historical ? past.isLoading : latest.isLoading) ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : historical && past.isError ? (
            <div className="panel py-10 text-center text-sm text-red-400">{t('market.timeline.notFound')}</div>
          ) : (
            <div
              className={`grid gap-4 xl:grid-cols-2 items-start transition-opacity duration-150 ${
                snapLoading ? 'opacity-60' : ''}`}
              aria-busy={snapLoading}
            >
              {/* Narxlar jadvali */}
              <div className="panel overflow-hidden">
                <div className="max-h-[70vh] overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-dark-card z-10">
                      <tr className="text-skin-muted border-b border-dark-border">
                        <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
                        <th className="text-right font-normal px-2 py-2">
                          <SeriesKey color={SERIES_COLORS.ask} /> {t('market.ask')}
                        </th>
                        <th className="text-right font-normal px-2 py-2">
                          <SeriesKey color={SERIES_COLORS.bid} /> {t('market.bid')}
                        </th>
                        <th className="text-right font-normal px-3 py-2" title={t('market.changeHint')}>
                          {t('market.change')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((it) => {
                        const active = it.code === itemCode
                        const change = percentChange(it.bestAsk, it.prevAsk) ?? percentChange(it.bestBid, it.prevBid)
                        const d = diff?.changed.get(it.code)
                        return (
                          <tr
                            key={it.code}
                            onClick={() => setParam('item', it.code)}
                            data-changed={d ? (d.price ? 'price' : 'volume') : undefined}
                            className={`cursor-pointer border-b border-dark-border/40 transition-colors ${
                              active ? 'bg-dark-gold/10' : d?.price ? 'bg-dark-gold/[0.05] hover:bg-dark-hover' : 'hover:bg-dark-hover'
                            }`}
                          >
                            <td className={`px-3 py-1.5 border-l-2 ${
                              active ? 'border-dark-gold' : d?.price ? 'border-dark-gold/35' : 'border-transparent'}`}>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setParam('item', it.code) }}
                                className="flex items-center gap-2 text-left text-skin-base focus:outline-none focus-visible:text-dark-gold"
                              >
                                <ItemImageIcon imageUrl={it.imageUrl} alt={nameOf(it)} size={20} fallbackColor={DEFAULT_CATEGORY_COLOR} />
                                <span className="truncate">{nameOf(it)}</span>
                                {d && !d.price && (
                                  <span className="shrink-0 w-1.5 h-1.5 rounded-full bg-dark-gold/50"
                                    title={t('market.timeline.volumeChangedHint')}>
                                    <span className="sr-only">{t('market.timeline.volumeChangedHint')}</span>
                                  </span>
                                )}
                                {d?.isNew && (
                                  <span className="shrink-0 text-[9px] px-1 py-px rounded border border-dark-gold/40 text-dark-gold"
                                    title={t('market.timeline.newItemHint')}>
                                    {t('market.timeline.newItem')}
                                  </span>
                                )}
                              </button>
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-base whitespace-nowrap">
                              <PriceWithDelta value={it.bestAsk} prev={d?.prevAsk ?? null} dir={d?.ask ?? 0} locale={locale} />
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-base whitespace-nowrap">
                              <PriceWithDelta value={it.bestBid} prev={d?.prevBid ?? null} dir={d?.bid ?? 0} locale={locale} />
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-skin-muted whitespace-nowrap">
                              <ChangeCell value={change} locale={locale} />
                            </td>
                          </tr>
                        )
                      })}
                      {filtered.length === 0 && (
                        <tr><td colSpan={4} className="px-3 py-8 text-center text-skin-dark">{t('market.noMatch')}</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {diff && diff.removed.length > 0 && (
                  <p className="px-3 py-2 border-t border-dark-border text-[11px] text-skin-dark" data-testid="market-removed-items">
                    {t('market.timeline.removedItems', { list: diff.removed.map(nameOf).join(', ') })}
                  </p>
                )}
              </div>

              {/* Tanlangan item: tarix va order kitobi */}
              {selected && (
                <div className="space-y-4 xl:sticky xl:top-[4.5rem]">
                  <div className="panel p-4 space-y-4">
                    <div className="flex items-center gap-3">
                      <ItemImageIcon imageUrl={selected.imageUrl} alt={nameOf(selected)} size={32} fallbackColor={DEFAULT_CATEGORY_COLOR} />
                      <div className="min-w-0">
                        <h2 className="text-sm text-skin-base truncate">{nameOf(selected)}</h2>
                        <p className="text-[10px] text-skin-dark font-mono">{selected.code}</p>
                      </div>
                      {selected.itemId && (
                        <Link
                          to={`/items/${selected.itemId}`}
                          className="ml-auto flex items-center gap-1 text-[11px] text-skin-muted hover:text-dark-gold"
                        >
                          {t('market.openItem')} <ExternalLink size={11} />
                        </Link>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <StatTile
                        label={t('market.askLong')}
                        value={formatPrice(selected.bestAsk, locale)}
                        unit={selected.pieces ? t('market.unitPcs') : t('market.unit')}
                        sub={`${t('market.onSale')}: ${formatKg(selected.askVolumeKg, locale)} ${qtyUnit}${
                          volumeDelta(selected.askVolumeKg, selectedDiff?.prevAskVolume)}`}
                        color={SERIES_COLORS.ask}
                        delta={tileDelta(selectedDiff, 'ask')}
                      />
                      <StatTile
                        label={t('market.bidLong')}
                        value={formatPrice(selected.bestBid, locale)}
                        unit={selected.pieces ? t('market.unitPcs') : t('market.unit')}
                        sub={`${t('market.wanted')}: ${formatKg(selected.bidVolumeKg, locale)} ${qtyUnit}${
                          volumeDelta(selected.bidVolumeKg, selectedDiff?.prevBidVolume)}`}
                        color={SERIES_COLORS.bid}
                        delta={tileDelta(selectedDiff, 'bid')}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-xs text-skin-base">
                          {t('market.history')} <span className="text-skin-dark">· {selected.pieces ? t('market.unitPcs') : t('market.unit')}</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTableView((v) => !v)}
                          className="flex items-center gap-1 text-[11px] text-skin-muted hover:text-dark-gold"
                        >
                          {tableView ? <LineChart size={12} /> : <Table2 size={12} />}
                          {tableView ? t('market.chartView') : t('market.tableView')}
                        </button>
                      </div>
                      {history.isLoading ? (
                        <div className="flex justify-center py-16"><Spinner /></div>
                      ) : !history.data || history.data.length === 0 ? (
                        <p className="py-12 text-center text-xs text-skin-dark">{t('market.noHistory')}</p>
                      ) : tableView ? (
                        <div className="max-h-64 overflow-y-auto border border-dark-border rounded-lg">
                          <table className="w-full text-xs">
                            <thead className="sticky top-0 bg-dark-card">
                              <tr className="text-skin-muted">
                                <th className="text-left font-normal px-3 py-1.5">{t('market.time')}</th>
                                <th className="text-right font-normal px-2 py-1.5">{t('market.ask')}</th>
                                <th className="text-right font-normal px-3 py-1.5">{t('market.bid')}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {[...history.data].reverse().slice(0, 500).map((p) => (
                                <tr key={p.capturedAt} className="border-t border-dark-border/40">
                                  <td className="px-3 py-1 text-skin-muted">
                                    {new Date(p.capturedAt).toLocaleString(locale)}
                                    {p.source === 'screenshot' && ` · ${t('market.sourceScreenshot')}`}
                                  </td>
                                  <td className="px-2 py-1 text-right tabular-nums text-skin-base">{formatPrice(p.bestAsk, locale)}</td>
                                  <td className="px-3 py-1 text-right tabular-nums text-skin-base">{formatPrice(p.bestBid, locale)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <PriceHistoryChart
                          points={history.data}
                          locale={locale}
                          askLabel={t('market.askLong')}
                          bidLabel={t('market.bidLong')}
                          screenshotLabel={t('market.sourceScreenshot')}
                          clippedNote={t('market.clipped')}
                          ariaLabel={t('market.chartAria', { item: nameOf(selected) })}
                          dimmed={history.isPlaceholderData && history.isFetching}
                          marker={historical && snap?.capturedAt ? Date.parse(snap.capturedAt) : null}
                          onPick={refs.length ? (tm) => {
                            const i = nearestSnapshot(refs, tm)
                            if (i >= 0) selectIndex(i)
                          } : undefined}
                        />
                      )}
                    </div>
                  </div>

                  <div className="panel p-4">
                    <h3 className="text-xs text-skin-base mb-3">{t('market.orderBook')}</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <OrderList title={t('market.askLong')} color={SERIES_COLORS.ask} orders={selected.asks}
                        prev={prevSnap ? selectedPrev?.asks ?? [] : undefined} pieces={selected.pieces} locale={locale} />
                      <OrderList title={t('market.bidLong')} color={SERIES_COLORS.bid} orders={selected.bids}
                        prev={prevSnap ? selectedPrev?.bids ?? [] : undefined} pieces={selected.pieces} locale={locale} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Foydalanuvchining narx shartlari — bo'lsa */}
          <MyPriceAlerts />

          {/* Barcha hablar bo'yicha sutkalik narx o'zgarishlari */}
          <PriceMoversPanel />
        </>
      )}
    </div>
  )
}

function SeriesKey({ color }: { color: string }) {
  return (
    <svg width="10" height="4" className="inline-block align-middle mr-1" aria-hidden="true">
      <line x1="1" y1="2" x2="9" y2="2" stroke={color} strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

/** O'zgarish yo'nalishi: o'sish — yashil, tushish — qizg'ish uchburchak. */
function DeltaArrow({ dir }: { dir: Direction }) {
  if (dir === 0) return null
  return (
    <span className={`text-[8px] leading-none ${dir > 0 ? 'text-emerald-400' : 'text-rose-400'}`} aria-hidden="true">
      {dir > 0 ? '▲' : '▼'}
    </span>
  )
}

/** Narx va oldingi snapshotga nisbatan o'zgarishi (bo'lsa): o'q va "было ..." izohi. */
function PriceWithDelta({ value, prev, dir, locale }: {
  value: number | null
  prev: number | null
  dir: Direction
  locale: string
}) {
  const { t } = useTranslation()
  if (dir === 0) return <>{formatPrice(value, locale)}</>
  const was = t('market.timeline.was', { price: formatPrice(prev, locale) })
  return (
    <span className="inline-flex items-center justify-end gap-1" title={was}>
      <DeltaArrow dir={dir} />
      {formatPrice(value, locale)}
      <span className="sr-only">({was})</span>
    </span>
  )
}

function StatTile({ label, value, unit, sub, color, delta }: {
  label: string
  value: string
  unit: string
  sub: string
  color: string
  /** Oldingi snapshotga nisbatan o'zgarish */
  delta?: { dir: Direction; text: string } | null
}) {
  return (
    <div className="rounded-lg border border-dark-border bg-dark-bg/60 px-3 py-2">
      <div className="text-[10px] text-skin-muted flex items-center">
        <SeriesKey color={color} />
        {label}
      </div>
      <div className="text-lg font-semibold text-skin-base mt-0.5">{value} <span className="text-[10px] font-normal text-skin-dark">{unit}</span></div>
      {delta && (
        <div className="text-[10px] text-skin-muted flex items-center gap-1">
          <DeltaArrow dir={delta.dir} /> {delta.text}
        </div>
      )}
      <div className="text-[10px] text-skin-dark">{sub}</div>
    </div>
  )
}

function OrderList({ title, color, orders, prev, pieces, locale }: {
  title: string
  color: string
  orders: MarketOrder[]
  /** Oldingi snapshotdagi order'lar — farqni ko'rsatish uchun; yo'q bo'lsa farq ko'rsatilmaydi. */
  prev?: MarketOrder[]
  pieces: boolean
  locale: string
}) {
  const { t } = useTranslation()
  const { rows, removed } = useMemo(() => diffOrders(orders, prev), [orders, prev])
  return (
    <div>
      <div className="text-[11px] text-skin-muted mb-1.5 flex items-center">
        <SeriesKey color={color} />
        {title}
      </div>
      {orders.length === 0 ? (
        <p className="text-[11px] text-skin-dark py-2">{t('market.noOrders')}</p>
      ) : (
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-skin-dark">
              <th className="text-left font-normal pb-1">{t('market.price')}</th>
              <th className="text-right font-normal pb-1">{pieces ? t('market.amountPcs') : t('market.amount')}</th>
              <th className="text-right font-normal pb-1 pl-2">{t('market.owner')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, BOOK_ROWS).map((o, i) => (
              <tr key={i} data-status={o.status}
                className={`border-t border-dark-border/30 ${o.status === 'new' ? 'bg-emerald-500/[0.07]' : ''}`}>
                <td className="py-0.5 tabular-nums text-skin-base whitespace-nowrap">
                  {formatPrice(o.price, locale)}
                  {o.status === 'new' && (
                    <span className="ml-1 text-[9px] px-1 py-px rounded border border-emerald-500/40 text-emerald-400"
                      title={t('market.timeline.orderNewHint')}>
                      {t('market.timeline.orderNew')}
                    </span>
                  )}
                </td>
                <td className="py-0.5 text-right tabular-nums text-skin-muted whitespace-nowrap">
                  {formatKg(o.amountKg, locale)}
                  {o.status === 'changed' && o.delta != null && (
                    <span
                      className={`ml-1 text-[10px] ${o.delta > 0 ? 'text-emerald-400' : 'text-rose-400'}`}
                      title={t('market.timeline.orderChangedHint', { amount: formatKg(o.amountKg! - o.delta, locale) })}
                    >
                      {formatSigned(o.delta, locale)}
                    </span>
                  )}
                </td>
                <td className="py-0.5 pl-2 text-right text-skin-muted truncate max-w-[110px]">
                  {o.owner || (o.npc ? '' : '—')}
                  {o.npc && (
                    <span className="ml-1 text-[9px] px-1 py-px rounded border border-dark-border text-skin-dark">NPC</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {orders.length > BOOK_ROWS && (
        <p className="text-[10px] text-skin-dark mt-1">{t('market.more', { count: orders.length - BOOK_ROWS })}</p>
      )}
      {removed.length > 0 && (
        <details className="mt-1 text-[10px] text-skin-dark" data-testid="orders-removed">
          <summary className="cursor-pointer hover:text-skin-muted">
            {t('market.timeline.ordersRemoved', { count: removed.length })}
          </summary>
          <ul className="mt-0.5 space-y-px">
            {removed.slice(0, BOOK_ROWS).map((o, i) => (
              <li key={i} className="line-through tabular-nums">
                {formatPrice(o.price, locale)} × {formatKg(o.amountKg, locale)}
                {(o.owner || o.npc) && ` · ${o.owner ?? 'NPC'}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

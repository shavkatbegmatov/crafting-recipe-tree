import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Bot as BotIcon, Copy, Crosshair, History, LocateFixed, LogIn, Map as MapIcon, Navigation, Package, Radio, X, Zap,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useItemLabels } from '../hooks/useItemLabels'
import { useLiveBots } from '../hooks/useLiveBots'
import { useMapBots, useMapHistory, useMapOverview, useMiningProfile } from '../hooks/useMap'
import { useMarketHubs } from '../hooks/useMarket'
import { useNow } from '../hooks/useNow'
import { useThrottledValue } from '../hooks/useThrottledValue'
import BotCargoHubs from '../components/map/BotCargoHubs'
import BotMiningInfo from '../components/map/BotMiningInfo'
import BotWatchSettings from '../components/map/BotWatchSettings'
import DepositFinderPanel from '../components/map/DepositFinderPanel'
import GameMapCanvas from '../components/map/GameMapCanvas'
import type { CanvasBot, MapTarget } from '../components/map/GameMapCanvas'
import MapTimeline from '../components/map/MapTimeline'
import {
  OverviewCursor, PLAY_DURATION_MS, botAt, buildHistoryIndex, tileVersionAt,
} from '../utils/mapHistory'
import Spinner from '../components/ui/Spinner'
import { CELL_GROUPS, CHUNK, SPACE_COLOR, codesMask, isSpace, nearColor, rgbCss, vividColor, type CellGroup } from '../utils/mapCells'
import type { MapMode } from '../utils/mapCells'
import {
  BOT_PERIODS, DEFAULT_BOT_PERIOD, botCargoValue, botColor, botFocus, botIdleMinutes, botLabel,
  botPosition, formatBotCargo, formatCoord, isBotLive, outOfEnergy, parseBotPeriod, withLive,
} from '../utils/mapBots'
import { botMining, cargoPartial } from '../utils/botMining'
import type { DepositCluster } from '../utils/mapDeposits'
import { oreBlockBounds, type BlockOre, type OreBlock } from '../utils/oreBlocks'
import { toast } from '../utils/toast'
import { mapClusters, parseView } from '../utils/mapView'
import { mapAreas, satelliteAtCell, satelliteName, withUnexplored } from '../utils/mapSatellites'
import SatelliteBadges from '../components/map/SatelliteBadges'
import MineralValueTable from '../components/map/MineralValueTable'
import type { ChunkBounds, MapView } from '../utils/mapView'
import { formatPrice, intlLocale, relativeTime } from '../utils/market'
import { saleRevenue } from '../utils/miningValue'
import { cargoSeller } from '../utils/cargoSale'

/**
 * O'yin xaritasi: recorder o'yin trafigidan yig'gan chunk'lar va foydalanuvchi botlarining yo'li.
 * Ko'rinish (x, y, z), rejim, ajratilgan jinslar va yo'l davri URL'da — havolani boshqalarga
 * yuborsa, xuddi shu joy ochiladi.
 */
export default function MapPage() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const locale = intlLocale(lang)
  const { user } = useAuth()
  const contentWidth = useContentWidth()
  const goBack = useGoBack()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const overview = useMapOverview(!!user)
  const period = parseBotPeriod(params.get('bh'))
  const botsQuery = useMapBots(period, !!user)
  const live = useLiveBots(!!user)
  const mining = useMiningProfile(!!user)
  // mineral nomi sayt tilida va rasmi (katalogda bo'lmasa — o'yin kodidan)
  const { itemLabel, itemName } = useItemLabels()
  const market = useMarketHubs(!!user)
  // "jonli" belgisi o'z vaqtida o'chsin (xabar kelmasa ham)
  const now = useNow(10_000)
  const [hiddenBots, setHiddenBots] = useState<ReadonlySet<string>>(new Set())
  const [follow, setFollow] = useState<string | null>(null)
  const [expandedCargo, setExpandedCargo] = useState<string | null>(null)
  const [expandedMining, setExpandedMining] = useState<string | null>(null)
  const [selectedDeposit, setSelectedDeposit] = useState<{ id: string; target: MapTarget } | null>(null)
  /** Qidirilgan ruda bloklari — xaritada ramka bilan. */
  const [oreBlocks, setOreBlocks] = useState<readonly OreBlock[] | null>(null)
  const blockRects = useMemo(() => oreBlocks?.map((b) => b.rect), [oreBlocks])

  const mode: MapMode = params.get('mode') === 'explored' ? 'explored' : 'geology'
  const hlParam = params.get('hl') ?? ''
  const highlight = useMemo(
    () => new Set(hlParam.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0)),
    [hlParam],
  )
  // faqat birinchi ochilishda — keyin ko'rinishni kanvas o'zi boshqaradi
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialView = useMemo(() => parseView(params.get('x'), params.get('y'), params.get('z')), [])
  const [focus, setFocus] = useState<{ bounds: ChunkBounds; seq: number } | null>(null)
  const flyTo = (bounds: ChunkBounds) => setFocus((f) => ({ bounds, seq: (f?.seq ?? 0) + 1 }))

  const onViewChange = useCallback((v: MapView) => {
    setParams((p) => {
      p.set('x', String(Math.round(v.x)))
      p.set('y', String(Math.round(v.y)))
      p.set('z', String(Number(v.s.toPrecision(3))))
      return p
    }, { replace: true })
  }, [setParams])

  const setMode = (m: MapMode) => setParams((p) => {
    if (m === 'geology') p.delete('mode')
    else p.set('mode', m)
    return p
  }, { replace: true })

  const toggleGroup = (codes: number[]) => setParams((p) => {
    const next = new Set(highlight)
    const on = codes.every((c) => next.has(c))
    for (const c of codes) {
      if (on) next.delete(c)
      else next.add(c)
    }
    if (next.size) p.set('hl', [...next].sort((a, b) => a - b).join(','))
    else p.delete('hl')
    return p
  }, { replace: true })

  const setPeriod = (h: number) => setParams((p) => {
    if (h === DEFAULT_BOT_PERIOD) p.delete('bh')
    else p.set('bh', String(h))
    return p
  }, { replace: true })

  const toggleBot = (id: string) => {
    // yashirilgan botni kuzatib bo'lmaydi
    if (!hiddenBots.has(id) && follow === id) setFollow(null)
    setHiddenBots((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const stopFollow = useCallback(() => setFollow(null), [])

  // --- Vaqt mashinasi: ?t=<unix ms> — xarita va botlar o'sha paytdagidek (davr — botlar davri) ---
  const historyQuery = useMapHistory(period, !!user)
  const index = useMemo(
    () => (historyQuery.data ? buildHistoryIndex(historyQuery.data) : null),
    [historyQuery.data],
  )
  const tParam = params.get('t')
  const [time, setTime] = useState<number | null>(() => {
    const n = Number(tParam)
    return tParam && Number.isFinite(n) && n > 0 ? n : null
  })
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  // davr almashsa ham payt davr ichida qoladi
  const at = time != null && index ? Math.min(index.to, Math.max(index.from, time)) : null

  const goLive = useCallback(() => {
    setPlaying(false)
    setTime(null)
  }, [])
  const pickTime = useCallback((t: number) => {
    setPlaying(false)
    setTime(t)
  }, [])
  const togglePlay = () => {
    if (!index) return
    if (playing) {
      setPlaying(false)
      return
    }
    if (time == null || time >= index.to) setTime(index.from)
    setPlaying(true)
  }

  // O'ynatish: butun davr 1× da bir daqiqada; ~20 kadr/s yetarli
  useEffect(() => {
    if (!playing || !index) return
    const rate = ((index.to - index.from) / PLAY_DURATION_MS) * speed
    let last = performance.now()
    let raf = requestAnimationFrame(function tick(now) {
      if (now - last >= 50) {
        const dt = now - last
        last = now
        setTime((cur) => Math.min(index.to, (cur ?? index.from) + dt * rate))
      }
      raf = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(raf)
  }, [playing, index, speed])
  useEffect(() => {
    if (playing && index && time != null && time >= index.to) goLive()
  }, [playing, index, time, goLive])

  // URL'ga — to'xtaganda (o'ynatish paytida har kadrda emas)
  useEffect(() => {
    if (playing) return
    const want = time == null ? null : String(Math.round(time))
    if (want === tParam) return
    const id = window.setTimeout(() => setParams((p) => {
      if (want == null) p.delete('t')
      else p.set('t', want)
      return p
    }, { replace: true }), 400)
    return () => window.clearTimeout(id)
  }, [time, playing, tParam, setParams])

  const cursor = useMemo(() => (index ? new OverviewCursor(index) : null), [index])
  const histChunks = useMemo(() => (cursor && at != null ? cursor.at(at) : null), [cursor, at])
  // Hujayralar (tile) so'rovi — payt to'xtaganda yoki sekin o'zgarganda
  const tileTime = useThrottledValue(at, 400)
  const tileAt = useMemo(
    () => (index && at != null && tileTime != null
      ? (tx: number, ty: number) => tileVersionAt(index, tx, ty, tileTime)
      : undefined),
    [index, at != null, tileTime], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const botsData = botsQuery.data
  // rang ro'yxatdagi o'ringa bog'liq — yashirilganlar boshqalarini qayta bo'yamaydi.
  // Jonli joy (WebSocket) bazadagidan yangi bo'lsa — undan; bazada hali yo'q bot oxiriga qo'shiladi.
  const allBots: CanvasBot[] = useMemo(() => {
    const list = botsData?.bots ?? []
    const known = new Set(list.map((b) => b.id))
    const fresh = [...live.bots.entries()].filter(([id]) => !known.has(id))
    return [
      ...list.map((b, i) => withLive({
        id: b.id,
        label: botLabel(b),
        color: botColor(i),
        points: b.points,
        pos: botPosition(b),
        lastSeenAt: b.lastSeenAt,
        telemetry: b.telemetry ?? null,
      }, live.bots.get(b.id))),
      ...fresh.map(([id, l], i) => ({
        id,
        label: botLabel({ id, name: l.name }),
        color: botColor(list.length + i),
        points: l.trail,
        pos: [l.x, l.y] as [number, number],
        lastSeenAt: new Date(l.t).toISOString(),
        telemetry: l.telemetry ?? null,
      })),
    ]
  }, [botsData, live.bots])
  const liveCount = allBots.filter((b) => !hiddenBots.has(b.id) && isBotLive(b.lastSeenAt, now)).length
  const followed = follow ? allBots.find((b) => b.id === follow) ?? null : null
  const visibleBots = useMemo(() => allBots.filter((b) => !hiddenBots.has(b.id)), [allBots, hiddenBots])
  const shownBots = useMemo(() => (at == null ? visibleBots : visibleBots.map((b) => {
    const s = botAt(b.points, at, { at: b.lastSeenAt ? Date.parse(b.lastSeenAt) : null, pos: b.pos })
    return {
      ...b,
      points: s.points,
      pos: s.pos,
      lastSeenAt: s.seenAt != null ? new Date(s.seenAt).toISOString() : null,
      telemetry: null,
    }
  })), [visibleBots, at])

  const sale = useMemo(() => saleRevenue(market.hubs), [market.hubs])
  const sellCargo = useMemo(() => cargoSeller(market.hubs), [market.hubs])
  const trackFrom = botsData ? Date.parse(botsData.from) : 0

  const clearHighlight = () => setParams((p) => {
    p.delete('hl')
    return p
  }, { replace: true })

  const selectDeposit = (deposit: DepositCluster, rockGroup: CellGroup, originBot: CanvasBot | null) => {
    stopFollow()
    setParams((p) => {
      p.set('hl', [...rockGroup.codes].sort((a, b) => a - b).join(','))
      return p
    }, { replace: true })
    const rockName = t(`map.cell.${rockGroup.key}`)
    const dist = deposit.distance != null ? ` · ${deposit.distance.toLocaleString(locale)}` : ''
    setSelectedDeposit({
      id: deposit.id,
      target: {
        pos: deposit.target,
        from: originBot?.pos ?? null,
        label: `${rockName}${dist}`,
        color: rgbCss(vividColor(rockGroup.color)),
      },
    })
    flyTo(deposit.bounds)
  }

  const selectBlock = (b: OreBlock, ore: BlockOre, rockGroup: CellGroup, originBot: CanvasBot | null) => {
    stopFollow()
    const dist = b.distance != null ? ` · ${b.distance.toLocaleString(locale)}` : ''
    setSelectedDeposit({
      id: b.id,
      target: {
        pos: b.target,
        from: originBot?.pos ?? null,
        label: `${itemName(ore.oreCode)}${dist}`,
        color: rgbCss(vividColor(rockGroup.color)),
      },
    })
    flyTo(oreBlockBounds(b))
  }

  const copyTargetCoords = async (pos: readonly [number, number]) => {
    const text = `${pos[0]}, ${pos[1]}`
    try {
      await navigator.clipboard?.writeText(text)
      toast.success(t('map.deposits.copiedCoords', { coords: formatCoord(pos[0], pos[1]) }))
    } catch {
      toast.info(text)
    }
  }

  const data = overview.data
  const shown = useMemo(
    () => (data && histChunks ? { ...data, chunks: histChunks } : data),
    [data, histChunks],
  )
  // Hududlar — hozirgi xaritadan (nomlar va ro'yxat vaqt bilan sakramasin)
  const geo = useMemo(
    () => (data ? { clusters: mapClusters(data.chunks), areas: mapAreas(data.chunks) } : null),
    [data],
  )
  // Jinslar soni va bo'sh joy ulushi — ko'rsatilayotgan paytdagi xaritadan
  const statsChunks = useThrottledValue(shown?.chunks, 400)
  const stats = useMemo(() => {
    if (!statsChunks || !geo) return null
    const counts = new Map<string, number>()
    let landChunks = 0
    let hollowSum = 0
    for (const c of statsChunks) {
      for (const g of CELL_GROUPS) {
        if (c[4] & codesMask(g.codes)) counts.set(g.key, (counts.get(g.key) ?? 0) + 1)
      }
      if (!isSpace(c[2])) {
        landChunks++
        hollowSum += c[3]
      }
    }
    return {
      counts,
      chunks: statsChunks.length,
      hollow: landChunks ? Math.round(hollowSum / landChunks) : 0,
      clusters: geo.clusters,
      areas: geo.areas,
    }
  }, [statsChunks, geo])

  // Hudud nomi: yo'ldosh nomi; yo'ldoshga tushmagan klaster — "Область N". Hali chunk'i yo'q
  // yo'ldoshlar ham ro'yxatda (minerallari ko'rinsin, bosilsa — o'sha joyga o'tiladi).
  const areas = useMemo(() => {
    let n = 0
    return withUnexplored(stats?.areas ?? []).map((a) => ({
      ...a,
      label: a.satellite ? satelliteName(a.satellite, lang) : t('map.region', { n: ++n }),
    }))
  }, [stats, lang, t])
  const areaLabels = useMemo(
    () => areas.filter((a) => a.satellite && a.count > 0).map((a) => ({ label: a.label, bounds: a })),
    [areas],
  )
  // ?sat=<id> (item sahifasidagi "qayerda qaziladi" havolasi) — shu yo'ldoshdan boshlanadi
  const satParam = params.get('sat')
  const satHome = satParam ? areas.find((a) => a.satellite?.id === satParam) ?? null : null
  const mountedRef = useRef(false)
  // Xarita sahifasining o'zidan Ctrl+K orqali boshqa yo'ldosh yoki botga sakralganda
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    const mapFocus = (location.state as { mapFocus?: ChunkBounds } | null)?.mapFocus
    if (!mapFocus) return
    stopFollow()
    flyTo(satHome ?? mapFocus)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])
  const mineralList = (codes: readonly string[]) => codes.map(itemName).join(', ')

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <MapIcon size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('map.loginRequired')}</p>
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

  const legend = stats ? CELL_GROUPS.filter((g) => stats.counts.has(g.key)) : []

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
          <MapIcon size={18} className="text-dark-gold" />
          {t('map.title')}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('map.subtitle')}</p>
      </div>

      {overview.isLoading || (data && !stats) ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : overview.isError || !data || !shown || !stats ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : data.chunks.length === 0 ? (
        <div className="panel py-12 text-center text-sm text-skin-dark">{t('map.noData')}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-1.5">
              {(['geology', 'explored'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  title={t(m === 'geology' ? 'map.modeGeologyHint' : 'map.modeExploredHint')}
                  className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
                    mode === m
                      ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                      : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
                  }`}
                >
                  {t(m === 'geology' ? 'map.modeGeology' : 'map.modeExplored')}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-skin-muted">
              <span>{t('map.chunks', { count: stats.chunks })}</span>
              <span>{t('map.exploredPct', { pct: stats.hollow })}</span>
              {data.updatedAt && (
                <span title={new Date(data.updatedAt).toLocaleString(intlLocale(i18n.language))}>
                  {t('map.updated', { time: relativeTime(data.updatedAt, intlLocale(i18n.language)) })}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1 min-w-0 space-y-2">
              <GameMapCanvas
                historyBadge={time != null && (
                  <div
                    className="pointer-events-auto flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border
                      border-amber-500/40 bg-[#241c10]/90 px-2 py-1 text-[11px] text-amber-200 shadow-panel"
                    data-testid="map-history-banner"
                  >
                    <History size={12} className="shrink-0" aria-hidden="true" />
                    {at != null ? (
                      <span title={t('map.timeline.bannerHint')}>
                        <span className="font-medium">
                          {t('map.timeline.banner', { time: new Date(at).toLocaleString(intlLocale(lang)) })}
                        </span>
                        <span className="text-amber-200/70">
                          {' '}({relativeTime(new Date(at).toISOString(), intlLocale(lang))})
                        </span>
                      </span>
                    ) : (
                      <span>{t('map.loading')}</span>
                    )}
                    <button
                      type="button"
                      onClick={goLive}
                      className="inline-flex items-center gap-1 rounded border border-amber-400/40 px-1.5 py-px
                        text-amber-100 hover:bg-amber-400/15 transition-colors"
                    >
                      <Radio size={10} /> {t('map.timeline.backToLive')}
                    </button>
                  </div>
                )}
                statusBadge={time == null && (liveCount > 0 || followed || selectedDeposit) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {liveCount > 0 && (
                      <span
                        className="flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-[#0d1f18]/90
                          px-2 py-1 text-[11px] text-emerald-200 shadow-panel"
                        title={t('map.liveHint')}
                        data-testid="map-live-badge"
                      >
                        <span className="relative flex w-2 h-2" aria-hidden="true">
                          <span className="absolute inline-flex w-full h-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                          <span className="relative inline-flex w-2 h-2 rounded-full bg-emerald-400" />
                        </span>
                        {t('map.live', { count: liveCount })}
                      </span>
                    )}
                    {followed && (
                      <span className="pointer-events-auto flex items-center gap-1.5 rounded-md border border-dark-gold/40
                        bg-dark-card/90 px-2 py-1 text-[11px] text-dark-gold shadow-panel">
                        <Navigation size={11} aria-hidden="true" />
                        {t('map.following', { name: followed.label })}
                        <button
                          type="button"
                          onClick={stopFollow}
                          title={t('map.botUnfollow')}
                          aria-label={t('map.botUnfollow')}
                          className="rounded p-px hover:bg-dark-gold/15 transition-colors"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    )}
                    {selectedDeposit && (
                      <span className="pointer-events-auto flex items-center gap-1.5 rounded-md border border-amber-500/40
                        bg-dark-card/90 px-2 py-1 text-[11px] text-amber-200 shadow-panel">
                        <Crosshair size={11} aria-hidden="true" />
                        <span className="font-mono tabular-nums">
                          {formatCoord(selectedDeposit.target.pos[0], selectedDeposit.target.pos[1])}
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyTargetCoords(selectedDeposit.target.pos)}
                          title={t('map.deposits.copyCoords')}
                          aria-label={t('map.deposits.copyCoords')}
                          className="rounded p-px hover:bg-dark-gold/15 transition-colors"
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedDeposit(null)}
                          title={t('map.deposits.clearTarget')}
                          aria-label={t('map.deposits.clearTarget')}
                          className="rounded p-px hover:bg-dark-gold/15 transition-colors"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    )}
                  </div>
                )}
                overview={shown}
                mode={mode}
                highlight={highlight}
                initialView={initialView}
                home={satHome ?? stats.clusters[0] ?? null}
                focus={focus}
                onViewChange={onViewChange}
                bots={shownBots}
                trackFrom={trackFrom}
                trackTo={at ?? undefined}
                tileAt={tileAt}
                areaLabels={areaLabels}
                follow={time == null ? follow : null}
                onFollowCancel={stopFollow}
                target={time == null ? selectedDeposit?.target ?? null : null}
                blocks={time == null ? blockRects : undefined}
                itemLabel={itemLabel}
                miningProfile={mining.data}
                sale={sale}
              />
              <MapTimeline
                index={index}
                time={at}
                onTime={pickTime}
                onLive={goLive}
                playing={playing}
                onTogglePlay={togglePlay}
                speed={speed}
                onSpeed={setSpeed}
                bots={visibleBots}
                loading={historyQuery.isFetching && !historyQuery.data}
                locale={intlLocale(lang)}
              />
            </div>

            <aside className="panel p-3 lg:w-60 shrink-0 self-start space-y-2">
              <div className="space-y-1.5 pb-2 border-b border-dark-border">
                <h2 className="text-xs font-semibold text-skin-base flex items-center gap-1.5">
                  <BotIcon size={13} className="text-dark-gold" /> {t('map.bots')}
                </h2>
                <div className="flex items-center gap-1" role="group" aria-label={t('map.periodTitle')}>
                  {BOT_PERIODS.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setPeriod(h)}
                      aria-pressed={period === h}
                      title={t('map.periodTitle')}
                      className={`flex-1 text-[11px] px-1 py-0.5 rounded-md border transition-colors ${
                        period === h
                          ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                          : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
                      }`}
                    >
                      {t(`map.period.h${h}`)}
                    </button>
                  ))}
                </div>
                {botsQuery.isError ? (
                  <p className="text-[11px] text-red-400">{t('common.loadFailed')}</p>
                ) : allBots.length === 0 ? (
                  <p className="text-[11px] text-skin-dark">
                    {botsQuery.isLoading ? t('map.loading') : t('map.botsEmpty')}
                  </p>
                ) : (
                  <>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-4 gap-y-0.5">
                      {allBots.map((b) => {
                        const shown = !hiddenBots.has(b.id)
                        const isLive = isBotLive(b.lastSeenAt, now)
                        const seen = b.lastSeenAt
                          ? relativeTime(b.lastSeenAt, intlLocale(i18n.language))
                          : null
                        const following = follow === b.id
                        const sat = b.pos ? satelliteAtCell(b.pos[0], b.pos[1]) : null
                        const where = sat ? satelliteName(sat, lang) : null
                        // to'xtagan bot ham oxirgi yuki va energiyasi bilan ko'rinadi; qazish va zZz — faqat jonlisida
                        const tel = b.telemetry
                        const noEnergy = outOfEnergy(tel)
                        const idleMin = isLive && tel ? botIdleMinutes(tel, now) : null
                        const cargoOpen = expandedCargo === b.id
                        const cargoItems = tel?.cargo?.filter((c) => c.amount > 0) ?? []
                        const cargoSales = sellCargo(cargoItems)
                        const bestSale = cargoSales[0]
                        const partial = tel != null && cargoPartial(tel)
                        const mining = isLive && tel ? botMining(tel, b.lastSeenAt ? Date.parse(b.lastSeenAt) : null) : null
                        return (
                          <li key={b.id} className="space-y-0.5">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => toggleBot(b.id)}
                                aria-pressed={shown}
                                title={t(shown ? 'map.botHide' : 'map.botShow')}
                                className={`flex-1 min-w-0 flex items-center gap-2 text-left text-xs px-1.5 py-1
                                  rounded-md transition-colors hover:bg-dark-hover/60 ${
                                  shown ? 'text-skin-base' : 'text-skin-dark'
                                }`}
                              >
                                <span
                                  className={`w-3 h-3 rounded-full shrink-0 ring-1 ring-black/60 ${shown ? '' : 'opacity-30'}`}
                                  style={{ backgroundColor: b.color }}
                                />
                                <span className="flex-1 truncate" title={where ? `${b.label} · ${where}` : b.label}>
                                  {b.label}
                                  {where && <span className="text-skin-dark"> · {where}</span>}
                                </span>
                                {isLive ? (
                                  tel?.status === 'docked' ? (
                                    <span
                                      className="text-[10px] text-sky-300 truncate max-w-[45%] shrink-0"
                                      title={tel.baseName || t('map.botStatus.docked')}
                                    >
                                      {tel.baseName || t('map.botStatus.docked')}
                                    </span>
                                  ) : tel?.status === 'idle' ? (
                                    <span
                                      className="flex items-center gap-1 text-[10px] text-amber-300 shrink-0"
                                      title={t('map.botStatus.idle')}
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                                      {idleMin != null && idleMin > 0
                                        ? t('map.botStatus.idleMin', { min: idleMin })
                                        : t('map.botStatus.idleShort')}
                                    </span>
                                  ) : (
                                    <span
                                      className="flex items-center gap-1 text-[10px] text-emerald-300 shrink-0"
                                      title={t('map.botLastSeen', { time: seen })}
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                                      {tel?.status === 'mining' ? t('map.botStatus.mining') : t('map.botLiveNow')}
                                    </span>
                                  )
                                ) : seen && (
                                  <span
                                    className="text-[10px] text-skin-dark truncate max-w-[45%]"
                                    title={t('map.botLastSeen', { time: seen })}
                                  >
                                    {seen}
                                  </span>
                                )}
                              </button>
                              {b.pos && (
                                <button
                                  type="button"
                                  onClick={() => flyTo(botFocus(b.pos!))}
                                  title={t('map.botLocate')}
                                  aria-label={`${t('map.botLocate')}: ${b.label}`}
                                  className="p-1 rounded-md text-dark-gold/80 hover:text-dark-gold hover:bg-dark-hover/60
                                    transition-colors"
                                >
                                  <LocateFixed size={12} />
                                </button>
                              )}
                              {b.pos && shown && time == null && (
                                <button
                                  type="button"
                                  onClick={() => setFollow(following ? null : b.id)}
                                  aria-pressed={following}
                                  title={t(following ? 'map.botUnfollow' : 'map.botFollow')}
                                  aria-label={`${t(following ? 'map.botUnfollow' : 'map.botFollow')}: ${b.label}`}
                                  className={`p-1 rounded-md transition-colors ${
                                    following
                                      ? 'bg-dark-gold/20 text-dark-gold'
                                      : 'text-dark-gold/80 hover:text-dark-gold hover:bg-dark-hover/60'
                                  }`}
                                >
                                  <Navigation size={12} />
                                </button>
                              )}
                            </div>
                            {tel && (mining || tel.cargoKg != null || noEnergy) && (
                              <div className="pl-6 pr-1 pb-0.5 space-y-1">
                                {mining && (
                                  <BotMiningInfo
                                    mining={mining}
                                    running={tel.status === 'mining'}
                                    open={expandedMining === b.id}
                                    onToggle={() => setExpandedMining(expandedMining === b.id ? null : b.id)}
                                    itemLabel={itemLabel}
                                    sale={sale}
                                    locale={locale}
                                  />
                                )}
                                {(tel.cargoKg != null || noEnergy) && (
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-skin-muted">
                                  {tel.cargoKg != null && (
                                    cargoItems.length > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => setExpandedCargo(cargoOpen ? null : b.id)}
                                        aria-expanded={cargoOpen}
                                        className="inline-flex items-center gap-1 hover:text-dark-gold transition-colors tabular-nums"
                                      >
                                        <Package size={10} className="text-dark-gold/80 shrink-0" />
                                        {formatBotCargo(tel.cargoKg, locale)} {t('map.botStatus.kg')}
                                        {bestSale && (
                                          <span
                                            className="text-green-300/90"
                                            title={partial
                                              ? t('map.botStatus.cargoPartial')
                                              : t('map.botStatus.cargoValueHint', {
                                                hub: bestSale.hubName,
                                                when: bestSale.capturedAt ? relativeTime(bestSale.capturedAt, locale, now) : '—',
                                              })}
                                          >
                                            · {partial ? '≥' : '≈'} {formatPrice(bestSale.revenue, locale)} ₣
                                          </span>
                                        )}
                                      </button>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 tabular-nums text-skin-dark">
                                        <Package size={10} className="shrink-0" />
                                        {formatBotCargo(tel.cargoKg, locale)} {t('map.botStatus.kg')}
                                      </span>
                                    )
                                  )}
                                  {noEnergy && (
                                    <span className="inline-flex items-center gap-0.5 text-red-400 font-medium">
                                      <Zap size={10} className="shrink-0" /> {t('map.botStatus.noEnergy')}
                                    </span>
                                  )}
                                </div>
                                )}
                                {cargoOpen && cargoItems.length > 0 && (
                                  <ul className="pl-3 border-l border-dark-border space-y-0.5 text-[10px] text-skin-muted">
                                    {cargoItems.map((c) => (
                                      <li key={c.code} className="flex items-center justify-between gap-2 tabular-nums">
                                        <span className="min-w-0 break-words">{itemName(c.code)}</span>
                                        <span className="shrink-0 text-skin-base">{formatBotCargo(c.amount, locale)}</span>
                                      </li>
                                    ))}
                                    {partial && <li className="text-amber-300/90">{t('map.botStatus.cargoPartial')}</li>}
                                  </ul>
                                )}
                                {cargoOpen && (
                                  <BotCargoHubs
                                    sales={cargoSales}
                                    split={botCargoValue(cargoItems, sale)}
                                    partial={partial}
                                    now={now}
                                    locale={locale}
                                  />
                                )}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                    <p className="text-[11px] text-skin-dark">{t('map.botsHint')}</p>
                  </>
                )}
              </div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-skin-base">{t('map.legend')}</h2>
                {highlight.size > 0 && (
                  <button
                    type="button"
                    onClick={clearHighlight}
                    className="text-[11px] text-skin-muted hover:text-dark-gold flex items-center gap-0.5 transition-colors"
                  >
                    <X size={11} /> {t('map.clear')}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-skin-dark">{t('map.legendHint')}</p>
              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-0.5">
                {legend.map((g) => {
                  const active = g.codes.every((c) => highlight.has(c))
                  return (
                    <li key={g.key}>
                      <button
                        type="button"
                        onClick={() => toggleGroup(g.codes)}
                        aria-pressed={active}
                        className={`w-full flex items-center gap-2 text-left text-xs px-1.5 py-1 rounded-md border
                          transition-colors ${
                          active
                            ? 'border-dark-gold/40 bg-dark-gold/10 text-skin-base'
                            : 'border-transparent text-skin-muted hover:text-skin-base hover:bg-dark-hover/60'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 ring-1 ring-white/25"
                          style={{ backgroundColor: rgbCss(nearColor(g)) }}
                        />
                        <span className="flex-1 truncate" title={t(`map.cell.${g.key}`)}>{t(`map.cell.${g.key}`)}</span>
                        <span className="text-[10px] text-skin-dark tabular-nums" title={t('map.chunkCountTitle')}>
                          {stats.counts.get(g.key)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {areas.length > 0 && (
                <div className="pt-2 border-t border-dark-border space-y-1">
                  <h2 className="text-xs font-semibold text-skin-base">{t('map.regions')}</h2>
                  <ul className="flex flex-wrap lg:flex-col gap-0.5">
                    {areas.map((c) => {
                      const s = c.satellite
                      const where = formatCoord(((c.x0 + c.x1 + 1) / 2) * CHUNK, ((c.y0 + c.y1 + 1) / 2) * CHUNK)
                      const title = [
                        c.count > 0 ? where : t('map.satelliteUnexplored'),
                        s?.gravity != null ? t('mining.gravity', { value: s.gravity }) : null,
                      ].filter(Boolean).join(' · ')
                      return (
                        <li key={s?.id ?? `${c.x0},${c.y0}`}>
                          <button
                            type="button"
                            onClick={() => flyTo(c)}
                            title={title}
                            className="w-full flex items-start gap-2 text-left text-xs px-1.5 py-1 rounded-md
                              text-skin-muted hover:text-skin-base hover:bg-dark-hover/60 transition-colors"
                          >
                            <LocateFixed size={12} className="shrink-0 mt-0.5 text-dark-gold/80" />
                            <span className="flex-1 min-w-0">
                              <span className="flex items-center gap-1">
                                <span className={`truncate ${c.count > 0 ? '' : 'text-skin-dark'}`}>{c.label}</span>
                                {s && <SatelliteBadges satellite={s} />}
                              </span>
                              {s && s.minerals.length > 0 && (
                                <span className="block text-[10px] leading-snug text-skin-dark">
                                  {mineralList(s.minerals)}
                                  {s.rare.length > 0 && <> · {t('mining.rareLine', { list: mineralList(s.rare) })}</>}
                                </span>
                              )}
                            </span>
                            <span className="text-[10px] text-skin-dark tabular-nums">{c.count || '—'}</span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
              <div className="flex items-center gap-2 text-[11px] text-skin-dark pt-1 border-t border-dark-border">
                <span className="w-3 h-3 rounded-sm shrink-0 ring-1 ring-white/25"
                  style={{ backgroundColor: rgbCss(SPACE_COLOR) }} />
                {t('map.cell.space')}
              </div>
              <p className="text-[11px] text-skin-dark">{t('map.controlsHint')}</p>
            </aside>
          </div>
        </>
      )}

      {/* Eng yaqin boy ruda konlari */}
      {data && data.chunks.length > 0 && (
        <DepositFinderPanel
          chunks={data.chunks}
          bots={allBots}
          followedBotId={follow}
          highlight={highlight}
          selectedTargetId={selectedDeposit?.id ?? null}
          lang={lang}
          locale={locale}
          itemName={itemName}
          onSelectDeposit={selectDeposit}
          onClearTarget={() => setSelectedDeposit(null)}
          onSelectBlock={selectBlock}
          onBlocks={setOreBlocks}
          miningProfile={mining.data}
          sale={sale}
        />
      )}

      {/* Botlar holati haqida bildirishnomalar (sayt va Telegram) */}
      <BotWatchSettings locale={locale} />

      {/* Nimani qazish foydali: yo'ldoshlar minerallari va bozor narxlari */}
      <MineralValueTable />
    </div>
  )
}

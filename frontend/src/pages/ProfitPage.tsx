import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle, ArrowLeft, ArrowLeftRight, ChevronDown, ChevronRight, Clock, Coins, ExternalLink, LogIn, Search,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useLocalizedField } from '../hooks/useLanguage'
import { useCategories, useItems } from '../hooks/useItems'
import { useMarketBases, useMarketHubs, useMarketLatest } from '../hooks/useMarket'
import { useRecipeBook } from '../hooks/useRecipeBook'
import type { CraftItem } from '../api/types'
import ChangeCell from '../components/market/ChangeCell'
import Chip from '../components/ui/Chip'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import NotInGameBadge from '../components/ui/NotInGameBadge'
import SortHeader from '../components/ui/SortHeader'
import Spinner from '../components/ui/Spinner'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'
import { formatTime } from '../utils/formatTime'
import {
  ageParts, formatKg, formatPrice, formatSigned, formatSignedPct, intlLocale, isLive, laterIso, relativeTime,
} from '../utils/market'
import { useNow } from '../hooks/useNow'
import { hubLabel, isStale, STALE_HOURS } from '../utils/trade'
import {
  bestHubRows, crossHubProfit, hubProfit, ingredientLines, sortRows, WIDE_SPREAD,
  type BestHubRow, type CrossHubProfit, type HubProfit, type ItemCost, type PriceSide, type ProfitItem, type ProfitRow, type SortKey,
} from '../utils/craftProfit'

const side = (v: string | null, fallback: PriceSide): PriceSide => (v === 'ask' || v === 'bid' ? v : fallback)

/** `?base=all` (yoki base berilmasa) — barcha hablar: har item uchun eng foydali hab. */
const ALL_HUBS = 'all'

/**
 * Bitta habda — oddiy qator; "Все хабы"da — qaysi habdan olingani bilan; "Из разных хабов"da —
 * sotish habi va ingredientlar olinadigan hablar bilan.
 */
type Row = ProfitRow & { hubId?: string | null; profitableHubs?: number; buyHubs?: string[] }

/** Qator hisobida qatnashgan hablar: ingredientlar olinadigan va mahsulot sotiladigan. */
const involvedHubs = (r: Row): string[] => [...new Set([...(r.buyHubs ?? []), ...(r.hubId ? [r.hubId] : [])])]

/**
 * Craft foydasi: market narxlari va retseptlar bo'yicha har bir yasaladigan item tannarxi,
 * sotish narxi, foydasi va soatlik foydasi. Ingredient bozordan olinadi yoki yasaladi — qaysi
 * biri arzon bo'lsa (hisob: utils/craftProfit.ts). Sukut bo'yicha barcha hablar hisoblanib, har
 * item uchun eng foydali hab ko'rsatiladi; bitta habni ham tanlash mumkin.
 */
export default function ProfitPage() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { user } = useAuth()
  const contentWidth = useContentWidth()
  const goBack = useGoBack('/')
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [onlyProfitable, setOnlyProfitable] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'perHour', desc: true })
  const [open, setOpen] = useState<number | null>(null)
  // Hab yoshi va "Онлайн" nuqtasi sahifa ochiq turganda ham to'g'ri qolsin
  const now = useNow(10_000)

  const bases = useMarketBases(!!user)
  const baseParam = params.get('base')
  const allHubs = !baseParam || baseParam === ALL_HUBS
  const baseId = allHubs ? null : baseParam
  const buySide = side(params.get('buy'), 'ask')
  const sellSide = side(params.get('sell'), 'ask')
  /** Faqat yangi narxli hablar ("Все хабы"da eskirgan hablar hisobga olinmaydi) */
  const freshOnly = params.get('fresh') === '1'
  /** Sotish va xarid narxi juda farq qiladigan (shubhali) qatorlarni yashirish */
  const hideSuspicious = params.get('sure') === '1'
  /** Ingredientlar eng arzon habdan, mahsulot eng qimmat habda (faqat "Все хабы"da) */
  const cross = allHubs && params.get('cross') === '1'
  const latest = useMarketLatest(user && !allHubs ? baseId : null)
  const market = useMarketHubs(!!user && allHubs)
  const items = useItems()
  const recipes = useRecipeBook()
  const categories = useCategories()

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true })
  }
  const toggleParam = (key: string, on: boolean) => {
    const next = new URLSearchParams(params)
    if (on) next.set(key, '1')
    else next.delete(key)
    setParams(next, { replace: true })
  }

  /** Ma'lumot yoshi qisqa: "12 мин", "3 ч" */
  const ageLabel = (iso: string | null) => {
    if (!iso) return '—'
    const a = ageParts(iso)
    return a.unit === 'now' ? t('profit.age.now') : t(`profit.age.${a.unit}`, { n: a.n })
  }

  const itemById = useMemo(() => new Map((items.data ?? []).map((it) => [it.id, it])), [items.data])
  const colorOf = (it: CraftItem | undefined) =>
    categories.data?.find((c) => c.code === it?.categoryCode)?.color || DEFAULT_CATEGORY_COLOR
  const nameOf = (id: number) => {
    const it = itemById.get(id)
    return it ? getField(it, 'name') || it.name : `#${id}`
  }

  // "Все хабы"da hisobga olinadigan hablar ("Только свежие" bo'lsa — faqat yangilari)
  const usedHubs = useMemo(
    () => market.hubs.filter((h) => !freshOnly || !isStale(h.capturedAt)),
    [market.hubs, freshOnly],
  )
  // Bitta hab — bitta hisob; "Все хабы" — har hab alohida, keyin har item uchun eng foydalisi
  const calcs = useMemo<HubProfit[]>(() => {
    const its = items.data ?? []
    const recs = recipes.data ?? []
    if (allHubs) return usedHubs.map((h) => hubProfit(h.id, its, recs, h.items, buySide, sellSide))
    return baseId ? [hubProfit(baseId, its, recs, latest.data?.items ?? [], buySide, sellSide)] : []
  }, [allHubs, usedHubs, baseId, latest.data, items.data, recipes.data, buySide, sellSide])
  const calcByHub = useMemo(() => new Map(calcs.map((c) => [c.hubId, c])), [calcs])
  const bestRows = useMemo(() => (allHubs ? bestHubRows(calcs) : []), [allHubs, calcs])
  const crossCalc = useMemo<CrossHubProfit | null>(
    () => (cross ? crossHubProfit(usedHubs, items.data ?? [], recipes.data ?? [], buySide, sellSide) : null),
    [cross, usedHubs, items.data, recipes.data, buySide, sellSide],
  )
  const rows = useMemo<Row[]>(
    () => (crossCalc ? crossCalc.rows : allHubs ? bestRows : calcs[0]?.rows ?? []),
    [crossCalc, allHubs, bestRows, calcs],
  )
  // "Из разных хабов"da solishtirish uchun: shu item bitta habda qancha foyda berardi
  const singleById = useMemo(() => new Map(bestRows.map((r) => [r.id, r])), [bestRows])
  const hubById = useMemo(() => new Map(market.hubs.map((h) => [h.id, h])), [market.hubs])
  const hubName = (id: string) => hubLabel(hubById.get(id))

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = rows.filter((r) => {
      if (onlyProfitable && !(r.profit != null && r.profit > 0)) return false
      if (hideSuspicious && r.spread != null && r.spread >= WIDE_SPREAD) return false
      if (!q) return true
      const it = itemById.get(r.id)
      return nameOf(r.id).toLowerCase().includes(q) || (it?.gameCode ?? '').toLowerCase().includes(q)
    })
    return sortRows(filtered, sort.key, sort.desc)
    // nameOf getField'ga bog'liq — til almashsa qayta hisoblanadi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, search, onlyProfitable, hideSuspicious, sort, itemById, getField])

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <Coins size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('profit.loginRequired')}</p>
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

  const loading = bases.isLoading || items.isLoading || recipes.isLoading
    || (allHubs ? market.loading : latest.isLoading)
  // "Все хабы"da bitta habning xatosi butun sahifani to'xtatmaydi — xulosada ogohlantiriladi
  const failed = bases.isError || items.isError || recipes.isError || (!allHubs && latest.isError)
  const noBases = bases.isSuccess && bases.data.length === 0
  const snap = latest.data
  const snapAt = laterIso(snap?.seenAt, snap?.capturedAt)
  const priced = rows.filter((r) => r.profit != null).length
  const profitable = rows.filter((r) => r.profit != null && r.profit > 0).length
  // Sanoqlar butun ro'yxat bo'yicha; "Без сомнительных" nechtasini yashirgani alohida aytiladi
  const hiddenSuspicious = hideSuspicious
    ? rows.filter((r) => r.spread != null && r.spread >= WIDE_SPREAD).length
    : 0
  // Hablararo yo'l bitta habdagidan foydaliroq bo'lgan itemlar
  const crossBetter = cross
    ? rows.filter((r) => {
      if (r.profit == null || r.profit <= 0 || involvedHubs(r).length < 2) return false
      const single = singleById.get(r.id)?.profit
      return single == null || r.profit > single + 0.005
    }).length
    : 0
  const summary = t('profit.summary', { count: rows.length, priced, profitable })
    + (cross ? ` · ${t('profit.crossBetter', { n: crossBetter })}` : '')
    + (hiddenSuspicious > 0 ? ` · ${t('profit.hiddenSuspicious', { count: hiddenSuspicious })}` : '')
  const freshHubs = market.hubs.filter((h) => !isStale(h.capturedAt)).length
  const newest = market.hubs.reduce<string | null>(
    (best, h) => (h.capturedAt && (!best || Date.parse(h.capturedAt) > Date.parse(best)) ? h.capturedAt : best),
    null,
  )
  const noFreshHubs = allHubs && freshOnly && market.hubs.length > 0 && freshHubs === 0
  const cols = allHubs ? 9 : 8

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== 'craft' }))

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
          <Coins size={18} className="text-dark-gold" />
          {t('profit.title')}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('profit.subtitle')}</p>
      </div>

      {failed ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : noBases ? (
        <div className="panel py-12 text-center text-sm text-skin-dark">{t('market.noData')}</div>
      ) : (
        <>
          {/* Filtrlar — bitta qator, jadvaldan yuqorida */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-skin-muted mr-1">{t('market.base')}</span>
              <Chip active={allHubs} onClick={() => setParam('base', ALL_HUBS)} title={t('profit.allHubsHint')}>
                {t('trade.allHubs')}
              </Chip>
              {bases.data?.map((b) => {
                // Narx o'zgarmagan bo'lsa ham recorder tasdiqlagan vaqt — yangilik shundan
                const seenAt = laterIso(b.lastSeenAt, b.lastCapturedAt)
                const stale = isStale(seenAt)
                const live = isLive(seenAt, now)
                return (
                  <Chip
                    key={b.id}
                    active={b.id === baseId}
                    onClick={() => setParam('base', b.id)}
                    title={seenAt
                      ? (live ? `${t('market.liveHint')} · ` : '') + t(stale ? 'profit.hubChipStale' : 'profit.hubChipHint', {
                        time: new Date(seenAt).toLocaleString(locale), hours: STALE_HOURS,
                      })
                      : undefined}
                  >
                    {live && <span className="inline-block w-1.5 h-1.5 mr-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />}
                    {b.name || b.id.slice(0, 8)}
                    <span className={`ml-1.5 text-[10px] inline-flex items-center gap-0.5 ${stale ? 'text-amber-400' : 'opacity-60'}`}>
                      {stale && <Clock size={9} aria-hidden="true" />}
                      {ageLabel(seenAt)}
                    </span>
                  </Chip>
                )
              })}
            </div>
            <div className="flex items-center gap-1.5" title={t('profit.buyHint')}>
              <span className="text-[11px] text-skin-muted mr-1">{t('profit.buySide')}</span>
              <Chip active={buySide === 'ask'} onClick={() => setParam('buy', 'ask')}>{t('profit.instant')}</Chip>
              <Chip active={buySide === 'bid'} onClick={() => setParam('buy', 'bid')}>{t('profit.byOrder')}</Chip>
            </div>
            <div className="flex items-center gap-1.5" title={t('profit.sellHint')}>
              <span className="text-[11px] text-skin-muted mr-1">{t('profit.sellSide')}</span>
              <Chip active={sellSide === 'ask'} onClick={() => setParam('sell', 'ask')}>{t('profit.byOrder')}</Chip>
              <Chip active={sellSide === 'bid'} onClick={() => setParam('sell', 'bid')}>{t('profit.instant')}</Chip>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip active={onlyProfitable} onClick={() => setOnlyProfitable((v) => !v)}>
                {t('profit.onlyProfitable')}
              </Chip>
              {allHubs && (
                <Chip
                  active={freshOnly}
                  onClick={() => toggleParam('fresh', !freshOnly)}
                  title={t('profit.freshOnlyHint', { hours: STALE_HOURS })}
                >
                  {t('profit.freshOnly')}
                </Chip>
              )}
              {allHubs && (
                <Chip active={cross} onClick={() => toggleParam('cross', !cross)} title={t('profit.crossHubsHint')}>
                  <ArrowLeftRight size={11} className="inline mr-1 -mt-0.5" aria-hidden="true" />
                  {t('profit.crossHubs')}
                </Chip>
              )}
              <Chip
                active={hideSuspicious}
                onClick={() => toggleParam('sure', !hideSuspicious)}
                title={t('profit.hideSuspiciousHint', { ratio: WIDE_SPREAD })}
              >
                {t('profit.hideSuspicious')}
              </Chip>
            </div>
            <label className="relative ml-auto w-full sm:w-56">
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

          {allHubs ? (
            market.hubs.length > 0 && (
              <p className="text-[11px] text-skin-muted">
                <span className={freshHubs < market.hubs.length ? 'text-amber-400/90' : undefined}>
                  {t('profit.freshSummary', { fresh: freshHubs, hubs: market.hubs.length, hours: STALE_HOURS })}
                </span>
                {newest && (
                  <span title={new Date(newest).toLocaleString(locale)}>
                    {' · '}{t('profit.newest', { ago: relativeTime(newest, locale) })}
                  </span>
                )}
                {' · '}
                {summary}
                {market.someFailed && <span className="text-red-400">{' · '}{t('trade.hubFailed')}</span>}
              </p>
            )
          ) : snapAt && (
            <p className="text-[11px] text-skin-muted">
              <span className={isStale(snapAt) ? 'text-amber-400' : undefined}>
                {isStale(snapAt) && <Clock size={11} className="inline mr-1 -mt-0.5" aria-hidden="true" />}
                {t('market.updated', {
                  ago: relativeTime(snapAt, locale),
                  time: new Date(snapAt).toLocaleString(locale),
                })}
                {isStale(snapAt) && <>{' · '}{t('profit.staleData', { hours: STALE_HOURS })}</>}
              </span>
              {' · '}
              {summary}
            </p>
          )}

          {loading ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : (
            <div className="panel overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-dark-card">
                    <tr className="text-skin-muted border-b border-dark-border">
                      <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
                      {allHubs && (
                        <th className="text-left font-normal px-2 py-2" title={t(cross ? 'profit.colSellHubHint' : 'profit.hubColHint')}>
                          {t(cross ? 'profit.colSellHub' : 'trade.colBestHub')}
                        </th>
                      )}
                      <SortHeader label={t('profit.colCost')} hint={t('profit.costHint')} active={sort.key === 'craft'} desc={sort.desc} onClick={() => toggleSort('craft')} />
                      <th className="text-right font-normal px-2 py-2" title={t('profit.sellHint')}>{t('profit.colSell')}</th>
                      <th className="text-right font-normal px-2 py-2" title={t('profit.changeHint')}>{t('profit.colChange')}</th>
                      <th
                        className="text-right font-normal px-2 py-2"
                        title={t(sellSide === 'ask' ? 'profit.volumeAskHint' : 'profit.volumeBidHint')}
                      >
                        {t(sellSide === 'ask' ? 'market.onSale' : 'market.wanted')}
                      </th>
                      <SortHeader label={t('profit.colProfit')} hint={t('profit.profitHint')} active={sort.key === 'profit'} desc={sort.desc} onClick={() => toggleSort('profit')} />
                      <SortHeader label={t('profit.colMargin')} hint={t('profit.marginHint')} active={sort.key === 'margin'} desc={sort.desc} onClick={() => toggleSort('margin')} />
                      <SortHeader label={t('profit.colPerHour')} hint={t('profit.perHourHint')} active={sort.key === 'perHour'} desc={sort.desc} onClick={() => toggleSort('perHour')} />
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => {
                      const it = itemById.get(r.id)
                      const expanded = open === r.id
                      const unit = it?.pieces ? t('market.unitPcs') : t('market.unit')
                      const rowHubId = allHubs ? r.hubId ?? null : baseId
                      const calc = crossCalc ?? (rowHubId ? calcByHub.get(rowHubId) : undefined)
                      const hub = allHubs && r.hubId ? hubById.get(r.hubId) : undefined
                      const hasPrices = r.profit != null || r.craft != null || r.sell != null
                      const involved = cross ? involvedHubs(r) : []
                      return (
                        <Fragment key={r.id}>
                          <tr
                            onClick={() => setOpen(expanded ? null : r.id)}
                            className={`cursor-pointer border-b border-dark-border/40 transition-colors ${
                              expanded ? 'bg-dark-gold/10' : 'hover:bg-dark-hover'
                            }`}
                          >
                            <td className={`px-3 py-1.5 border-l-2 ${expanded ? 'border-dark-gold' : 'border-transparent'}`}>
                              <button
                                type="button"
                                aria-expanded={expanded}
                                onClick={(e) => { e.stopPropagation(); setOpen(expanded ? null : r.id) }}
                                className="flex items-center gap-2 text-left text-skin-base focus:outline-none focus-visible:text-dark-gold"
                              >
                                {expanded ? <ChevronDown size={12} className="text-skin-dark" /> : <ChevronRight size={12} className="text-skin-dark" />}
                                <ItemImageIcon imageUrl={it?.imageUrl ?? null} alt={nameOf(r.id)} size={20} fallbackColor={colorOf(it)} />
                                <span className="truncate">{nameOf(r.id)}</span>
                                {it?.inGame === false && <NotInGameBadge iconOnly />}
                              </button>
                            </td>
                            {allHubs && (
                              <td className="px-2 py-1.5 whitespace-nowrap">
                                {hub && hasPrices ? (
                                  <span className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => { e.stopPropagation(); setParam('base', hub.id) }}
                                      title={t('profit.hubHint', {
                                        ago: hub.capturedAt ? relativeTime(hub.capturedAt, locale) : '—',
                                      })}
                                      className={`inline-flex items-center gap-1 hover:text-dark-gold transition-colors ${
                                        isStale(hub.capturedAt) ? 'text-amber-400' : 'text-skin-base'
                                      }`}
                                    >
                                      {isStale(hub.capturedAt) && <Clock size={11} aria-hidden="true" />}
                                      {hubLabel(hub)}
                                    </button>
                                    <span
                                      className={`text-[10px] ${isStale(hub.capturedAt) ? 'text-amber-400/80' : 'text-skin-dark'}`}
                                      data-testid="hub-age"
                                    >
                                      {ageLabel(hub.capturedAt)}
                                    </span>
                                    {involved.length > 1 && (
                                      <span
                                        className="inline-flex items-center gap-0.5 text-[10px] text-sky-400"
                                        title={t('profit.crossHubsTitle', {
                                          buy: (r.buyHubs ?? []).map(hubName).join(', '),
                                          sell: hubLabel(hub),
                                        })}
                                        data-testid="cross-hubs"
                                      >
                                        <ArrowLeftRight size={10} aria-hidden="true" />
                                        {involved.length}
                                      </span>
                                    )}
                                    {(r.profitableHubs ?? 0) > 1 && (
                                      <span
                                        className="text-[10px] text-skin-dark"
                                        title={t('profit.profitableHubs', { count: r.profitableHubs })}
                                      >
                                        +{(r.profitableHubs ?? 0) - 1}
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  <span className="text-skin-dark">—</span>
                                )}
                              </td>
                            )}
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-base whitespace-nowrap">
                              {r.craft != null ? (
                                <>{formatPrice(r.craft, locale)} <span className="text-[10px] text-skin-dark">{unit}</span></>
                              ) : (
                                <span className="text-skin-dark" title={t('profit.missing', { items: r.craftMissing.map(nameOf).join(', ') })}>—</span>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-base whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                                {r.spread != null && r.spread >= WIDE_SPREAD && (
                                  <span title={t('profit.spread', { ratio: formatRatio(r.spread, locale) })} className="inline-flex">
                                    <AlertTriangle size={11} className="text-amber-400" aria-hidden="true" />
                                    <span className="sr-only">{t('profit.spread', { ratio: formatRatio(r.spread, locale) })}</span>
                                  </span>
                                )}
                                {formatPrice(r.sell, locale)}
                              </span>
                            </td>
                            <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${tone(r.sellChange)}`}>
                              <ChangeCell value={r.sellChange} locale={locale} />
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted whitespace-nowrap">
                              {r.sellVolume != null ? (
                                <>{formatKg(r.sellVolume, locale)} <span className="text-[10px] text-skin-dark">{it?.pieces ? t('market.pcs') : t('market.kg')}</span></>
                              ) : (
                                <span className="text-skin-dark">—</span>
                              )}
                            </td>
                            <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${tone(r.profit)}`}>
                              {formatSigned(r.profit, locale)}
                            </td>
                            <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${tone(r.margin)}`}>
                              {r.margin == null ? '—' : `${formatSignedPct(r.margin, locale)}%`}
                            </td>
                            <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${tone(r.perHour)}`}>
                              {formatSigned(r.perHour, locale)}
                            </td>
                          </tr>
                          {expanded && calc && (
                            <tr className="border-b border-dark-border/40 bg-dark-bg/40">
                              <td colSpan={cols} className="px-3 py-3">
                                <Breakdown
                                  row={r}
                                  item={calc.itemById.get(r.id)!}
                                  craftItem={it}
                                  costs={calc.costs}
                                  itemById={itemById}
                                  nameOf={nameOf}
                                  colorOf={colorOf}
                                  baseId={rowHubId}
                                  sellSide={sellSide}
                                  locale={locale}
                                  cross={crossCalc && involved.length > 1 ? {
                                    buyHub: crossCalc.buyHub,
                                    hubName,
                                    single: singleById.get(r.id) ?? null,
                                  } : null}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                    {visible.length === 0 && (
                      <tr>
                        <td colSpan={cols} className="px-3 py-8 text-center text-skin-dark">
                          {noFreshHubs ? t('profit.noFresh', { hours: STALE_HOURS }) : t('market.noMatch')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="text-[11px] text-skin-dark">
            {t(cross ? 'profit.footnoteCross' : allHubs ? 'profit.footnoteAll' : 'profit.footnote')} {t('profit.autoRefresh')}
          </p>
        </>
      )}
    </div>
  )
}

/** "Из разных хабов": ingredient qaysi habdan olinadi va bitta habdagi natija. */
interface CrossInfo {
  buyHub: Map<number, string>
  hubName: (id: string) => string
  single: BestHubRow | null
}

function Breakdown({ row, item, craftItem, costs, itemById, nameOf, colorOf, baseId, sellSide, locale, cross }: {
  row: ProfitRow
  item: ProfitItem
  craftItem: CraftItem | undefined
  costs: Map<number, ItemCost>
  itemById: Map<number, CraftItem>
  nameOf: (id: number) => string
  colorOf: (it: CraftItem | undefined) => string
  baseId: string | null
  sellSide: PriceSide
  locale: string
  cross: CrossInfo | null
}) {
  const { t } = useTranslation()
  const lines = ingredientLines(item, costs)
  const unitOf = (it: CraftItem | undefined) => (it?.pieces ? t('market.pcs') : t('market.kg'))
  const priceUnit = craftItem?.pieces ? t('market.unitPcs') : t('market.unit')
  const marketLink = craftItem?.gameCode && baseId
    ? `/market?base=${encodeURIComponent(baseId)}&item=${encodeURIComponent(craftItem.gameCode)}`
    : null

  return (
    <div className="space-y-3">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="text-skin-dark">
            <th className="text-left font-normal pb-1">{t('profit.ingredient')}</th>
            <th className="text-right font-normal pb-1">{t('profit.qty')}</th>
            <th className="text-left font-normal pb-1 pl-3">{t('profit.source')}</th>
            <th className="text-right font-normal pb-1">{t('profit.unitCost')}</th>
            <th className="text-right font-normal pb-1">{t('profit.subtotal')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const ing = itemById.get(l.itemId)
            return (
              <tr key={l.itemId} className="border-t border-dark-border/30">
                <td className="py-1">
                  <Link to={`/items/${l.itemId}`} className="inline-flex items-center gap-1.5 text-skin-base hover:text-dark-gold">
                    <ItemImageIcon imageUrl={ing?.imageUrl ?? null} alt={nameOf(l.itemId)} size={16} fallbackColor={colorOf(ing)} />
                    {nameOf(l.itemId)}
                  </Link>
                </td>
                <td className="py-1 text-right tabular-nums text-skin-muted whitespace-nowrap">
                  {formatKg(l.quantity, locale)} {unitOf(ing)}
                </td>
                <td className="py-1 pl-3 text-skin-muted">
                  {l.source === 'craft' ? t('profit.sourceCraft') : l.source === 'buy' ? (
                    <>
                      {t('profit.sourceBuy')}
                      {cross?.buyHub.get(l.itemId) && (
                        <span className="text-skin-base" data-testid="ingredient-hub">
                          {' · '}{cross.hubName(cross.buyHub.get(l.itemId)!)}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-amber-400">{t('profit.noPrice')}</span>
                  )}
                </td>
                <td className="py-1 text-right tabular-nums text-skin-muted">{formatPrice(l.unitCost, locale)}</td>
                <td className="py-1 text-right tabular-nums text-skin-base">{formatPrice(l.subtotal, locale)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>

      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-skin-muted">
        <span>
          {t('profit.colCost')}:{' '}
          <span className="text-skin-base tabular-nums">{formatPrice(row.craft, locale)}</span> {priceUnit}
        </span>
        {row.craftSeconds > 0 && (
          <span>{t('profit.craftTime', { time: formatTime(Math.round(row.craftSeconds)) })}</span>
        )}
        {row.sellVolume != null && (
          <span>
            {t(sellSide === 'ask' ? 'profit.volumeAsk' : 'profit.volumeBid', {
              amount: formatKg(row.sellVolume, locale),
              unit: unitOf(craftItem),
            })}
          </span>
        )}
      </div>

      {cross && (
        <p className="text-[11px] text-skin-muted" data-testid="cross-single">
          {cross.single?.profit != null
            ? t('profit.crossSingle', {
              profit: formatSigned(cross.single.profit, locale),
              hub: cross.hubName(cross.single.hubId),
            })
            : t('profit.crossSingleNone')}
        </p>
      )}
      {row.craft == null && row.craftMissing.length > 0 && (
        <p className="text-[11px] text-amber-400">{t('profit.missing', { items: row.craftMissing.map(nameOf).join(', ') })}</p>
      )}
      {row.buy != null && row.craft != null && row.buy < row.craft && (
        <p className="text-[11px] text-amber-400">{t('profit.buyCheaper', { price: `${formatPrice(row.buy, locale)} ${priceUnit}` })}</p>
      )}
      {row.spread != null && row.spread >= WIDE_SPREAD && (
        <p className="text-[11px] text-amber-400">{t('profit.spread', { ratio: formatRatio(row.spread, locale) })}</p>
      )}

      <div className="flex flex-wrap gap-4 text-[11px]">
        <Link to={`/items/${row.id}`} className="inline-flex items-center gap-1 text-skin-muted hover:text-dark-gold">
          {t('profit.openItem')} <ExternalLink size={11} />
        </Link>
        {marketLink && (
          <Link to={marketLink} className="inline-flex items-center gap-1 text-skin-muted hover:text-dark-gold">
            {t('profit.openMarket')} <ExternalLink size={11} />
          </Link>
        )}
      </div>
    </div>
  )
}

function tone(v: number | null): string {
  if (v == null) return 'text-skin-dark'
  if (v > 0) return 'text-green-400'
  if (v < 0) return 'text-red-400'
  return 'text-skin-muted'
}

function formatRatio(v: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: v >= 10 ? 0 : 1 }).format(v)
}

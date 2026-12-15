import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle, ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Clock, ExternalLink, LogIn, Route, Search,
  ShieldCheck,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGameStorage } from '../hooks/useGameStorage'
import { useGoBack } from '../hooks/useGoBack'
import { useLocalizedField } from '../hooks/useLanguage'
import { useMarketHubs, useMarketStats } from '../hooks/useMarket'
import { normCode } from '../utils/craftProfit'
import { refreshPlan } from '../utils/refreshPlan'
import {
  MIN_SEEN_HOURS, RISK_DAYS, routeRisk, STABLE_SPREAD, statsIndex,
  type RouteRisk, type Stability, type StatsIndex,
} from '../utils/routeRisk'
import CargoPlanner from '../components/trade/CargoPlanner'
import HubCompare from '../components/trade/HubCompare'
import MarketDeals from '../components/trade/MarketDeals'
import OrderWatch from '../components/trade/OrderWatch'
import TradeHistory from '../components/trade/TradeHistory'
import RefreshPlan from '../components/trade/RefreshPlan'
import RouteAlertSettings from '../components/trade/RouteAlertSettings'
import Chip from '../components/ui/Chip'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import SortHeader from '../components/ui/SortHeader'
import Spinner from '../components/ui/Spinner'
import {
  formatKg, formatPrice, formatSigned, formatSignedPct, humanizeCode, intlLocale, relativeTime,
} from '../utils/market'
import {
  hubLabel, isStale, sortByKey, STALE_HOURS, storageSales, tradeRoutes,
  type HubBook, type StorageSale, type TradeRoute,
} from '../utils/trade'

type Mode = 'routes' | 'storage' | 'compare' | 'deals' | 'orders' | 'history'
const MODES: Mode[] = ['routes', 'storage', 'compare', 'deals', 'orders', 'history']
const MODE_LABELS: Record<Mode, string> = {
  routes: 'trade.modeRoutes',
  storage: 'trade.modeStorage',
  compare: 'trade.modeCompare',
  deals: 'trade.modeDeals',
  orders: 'trade.modeOrders',
  history: 'trade.modeHistory',
}
type RouteSort = 'profit' | 'roi' | 'perUnit'
type SaleSort = 'gain' | 'revenue'

interface Named {
  code: string
  name: string | null
  nameUz: string | null
  nameEn: string | null
  nameUzCyr: string | null
}

const marketLink = (base: string, code: string) =>
  `/market?base=${encodeURIComponent(base)}&item=${encodeURIComponent(code)}`

/**
 * Savdo: barcha hablarning oxirgi order kitoblari bo'yicha qayerda sotib olib qayerda sotish
 * foydali, ombordagi mollarni qayerda qimmatroq sotish mumkin (hisob: utils/trade.ts), hablarni
 * solishtirish (utils/hubCompare.ts), odatiy narxga nisbatan foydali savdolar (utils/deals.ts) va
 * o'yindagi orderlaringiz raqobati (utils/myOrders.ts).
 */
export default function TradePage() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { user } = useAuth()
  const contentWidth = useContentWidth()
  const goBack = useGoBack('/')
  const [params, setParams] = useSearchParams()
  const mode: Mode = MODES.find((m) => m === params.get('mode')) ?? 'routes'
  // ?fresh=1 — yo'llar faqat narxlari yangi hablar orasida (tranzitlar kamdan-kam yangilanadi)
  const fresh = params.get('fresh') === '1'
  // ?q= — item sahifasidan kelganda shu item bo'yicha qidiruv
  const urlQuery = params.get('q')
  const [search, setSearch] = useState(() => urlQuery ?? '')
  // Sahifada turganda bildirishnoma havolasi (?q=) bosilsa — qidiruv yangilanadi
  useEffect(() => {
    setSearch(urlQuery ?? '')
  }, [urlQuery])
  const [routeSort, setRouteSort] = useState<{ key: RouteSort; desc: boolean }>({ key: 'profit', desc: true })
  const [saleSort, setSaleSort] = useState<{ key: SaleSort; desc: boolean }>({ key: 'gain', desc: true })
  const [onlyGain, setOnlyGain] = useState(true)
  const [open, setOpen] = useState<string | null>(null)

  const { bases, hubs, loading: hubsLoading, someFailed } = useMarketHubs(!!user)
  const storages = useGameStorage(!!user)
  // Eski narxli hablardagi narx qanchalik o'zgarib turishi — faqat yo'llar rejimida kerak
  const riskStats = useMarketStats(!!user && mode === 'routes', RISK_DAYS)
  const riskIndex = useMemo(() => (riskStats.data ? statsIndex(riskStats.data) : null), [riskStats.data])

  const hubById = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs])
  const routeHubs = useMemo(() => (fresh ? hubs.filter((h) => !isStale(h.capturedAt)) : hubs), [hubs, fresh])
  // Tanlangan hab "faqat yangilari"da yo'q bo'lsa — filtr qo'llanmaydi (URL'da qoladi, o'chirilsa qaytadi)
  const pick = (id: string | null) => (id && routeHubs.some((h) => h.id === id) ? id : '')
  const from = pick(params.get('from'))
  const to = pick(params.get('to'))
  const routes = useMemo(() => tradeRoutes(routeHubs), [routeHubs])
  const sales = useMemo(() => storageSales(storages.data ?? [], hubs), [storages.data, hubs])
  // Qayerga borib narxni yangilash kerak — "faqat yangilari"dan qat'i nazar barcha yo'llar bo'yicha
  const allRoutes = useMemo(() => (fresh ? tradeRoutes(hubs) : routes), [fresh, hubs, routes])
  const refreshTargets = useMemo(() => refreshPlan(hubs, allRoutes, sales), [hubs, allRoutes, sales])

  // useCallback: solishtirish va savdolar komponentlari ularga qarab hisobni qayta qiladi
  const nameOf = useCallback((x: Named) => getField(x, 'name') || humanizeCode(x.code), [getField])
  const q = search.trim().toLowerCase()
  // Kod belgilarsiz: hablarda "Carbon Mass" va "CarbonMass" — bitta item
  const qCode = normCode(q)
  const matches = useCallback(
    (x: Named) => !q || nameOf(x).toLowerCase().includes(q) || (!!qCode && normCode(x.code).includes(qCode)),
    [q, qCode, nameOf],
  )

  const visibleRoutes = useMemo(
    () => sortByKey(
      routes.filter((r) => (!from || r.from === from) && (!to || r.to === to) && matches(r.item)),
      (r) => r[routeSort.key],
      routeSort.desc,
    ),
    // matches nameOf/getField'ga bog'liq — til almashsa qayta hisoblanadi
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routes, from, to, q, routeSort, getField],
  )
  const visibleSales = useMemo(
    () => sortByKey(
      sales.filter((s) => (!onlyGain || s.gain == null || s.gain > 0.005) && matches(s.item)),
      (s) => (saleSort.key === 'gain' ? s.gain : s.options[0].sale.revenue),
      saleSort.desc,
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sales, onlyGain, q, saleSort, getField],
  )

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
    setOpen(null)
  }

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <Route size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('trade.loginRequired')}</p>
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

  const loading = hubsLoading || (mode === 'storage' && storages.isLoading)
  const noBases = bases.isSuccess && bases.data.length === 0
  const better = sales.filter((s) => s.gain != null && s.gain > 0.005).length
  // Ombor narxi olinmagan bazada: joyida sotish bilan solishtirib bo'lmaydi, filtr ularni yashirmaydi
  const noLocal = sales.filter((s) => s.gain == null).length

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
          <Route size={18} className="text-dark-gold" />
          {t('trade.title')}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('trade.subtitle')}</p>
      </div>

      {bases.isError && mode !== 'history' ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : noBases && mode !== 'history' ? (
        <div className="panel py-12 text-center text-sm text-skin-dark">{t('market.noData')}</div>
      ) : (
        <>
          {/* Rejim va filtrlar — bitta qator, jadvaldan yuqorida */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {MODES.map((m) => (
                <Chip key={m} active={mode === m} onClick={() => setParam('mode', m === 'routes' ? '' : m)}>
                  {t(MODE_LABELS[m])}
                </Chip>
              ))}
            </div>
            {mode === 'routes' && (
              <div className="flex flex-wrap items-center gap-2">
                <HubSelect label={t('trade.from')} value={from} hubs={routeHubs} onChange={(v) => setParam('from', v)} />
                <ArrowRight size={12} className="text-skin-dark" aria-hidden="true" />
                <HubSelect label={t('trade.to')} value={to} hubs={routeHubs} onChange={(v) => setParam('to', v)} />
                <Chip
                  active={fresh}
                  onClick={() => setParam('fresh', fresh ? '' : '1')}
                  title={t('trade.freshOnlyHint', { hours: STALE_HOURS })}
                >
                  {t('trade.freshOnly')}
                </Chip>
              </div>
            )}
            {mode === 'storage' && (
              <Chip active={onlyGain} onClick={() => setOnlyGain((v) => !v)} title={t('trade.onlyGainHint')}>
                {t('trade.onlyGain')}
              </Chip>
            )}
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

          {/* Har habning narxlari qachon olingani: NPC buyurtmalari o'zgarib turadi */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-skin-muted">
            <span>{t('trade.dataAge')}</span>
            {hubs.map((h) => {
              const stale = isStale(h.capturedAt)
              return (
                <span
                  key={h.id}
                  className={`inline-flex items-center gap-1 ${stale ? 'text-amber-400' : ''}`}
                  title={h.capturedAt ? new Date(h.capturedAt).toLocaleString(locale) : undefined}
                >
                  {stale && <AlertTriangle size={10} aria-hidden="true" />}
                  {hubLabel(h)} · {h.capturedAt ? relativeTime(h.capturedAt, locale) : '—'}
                  {stale && <span className="sr-only">{t('trade.staleShort')}</span>}
                </span>
              )
            })}
            {someFailed && <span className="text-red-400">{t('trade.hubFailed')}</span>}
          </div>

          {!loading && (mode === 'routes' || mode === 'storage') && (
            <RefreshPlan
              targets={refreshTargets}
              hubName={(id) => hubLabel(hubById.get(id))}
              nameOf={nameOf}
              locale={locale}
            />
          )}

          {!loading && (mode === 'routes' || mode === 'storage') && (
            <p className="text-[11px] text-skin-muted">
              {mode === 'routes'
                ? t('trade.routesSummary', { routes: routes.length, items: new Set(routes.map((r) => r.code)).size })
                : t('trade.storageSummary', { items: sales.length, better })}
              {mode === 'storage' && noLocal > 0 && (
                <span title={t('trade.storageNoLocalHint')}> · {t('trade.storageNoLocal', { n: noLocal })}</span>
              )}
            </p>
          )}

          {loading ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : mode === 'compare' ? (
            <HubCompare hubs={hubs} nameOf={nameOf} matches={matches} locale={locale} />
          ) : mode === 'deals' ? (
            <MarketDeals hubs={hubs} storages={storages.data ?? []} nameOf={nameOf} matches={matches} locale={locale} />
          ) : mode === 'orders' ? (
            <OrderWatch hubs={hubs} nameOf={nameOf} matches={matches} locale={locale} />
          ) : mode === 'history' ? (
            <TradeHistory hubs={hubs} nameOf={nameOf} matches={matches} locale={locale} />
          ) : mode === 'routes' ? (
            <>
              <RouteAlertSettings locale={locale} />
              <CargoPlanner
                hubs={routeHubs}
                storages={storages.data}
                from={from}
                to={to}
                nameOf={nameOf}
                onPick={(f, d) => {
                  const next = new URLSearchParams(params)
                  next.set('from', f)
                  next.set('to', d)
                  setParams(next, { replace: true })
                  setOpen(null)
                }}
                locale={locale}
              />
              <RoutesTable
                rows={visibleRoutes}
                hubById={hubById}
                riskIndex={riskIndex}
                nameOf={nameOf}
                sort={routeSort}
                onSort={(key) => setRouteSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }))}
                open={open}
                setOpen={setOpen}
                locale={locale}
              />
            </>
          ) : (storages.data?.length ?? 0) === 0 ? (
            <div className="panel py-12 text-center text-sm text-skin-dark">{t('trade.noStorage')}</div>
          ) : (
            <SalesTable
              rows={visibleSales}
              hubById={hubById}
              nameOf={nameOf}
              sort={saleSort}
              onSort={(key) => setSaleSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }))}
              open={open}
              setOpen={setOpen}
              locale={locale}
            />
          )}
          {(mode === 'routes' || mode === 'storage') && (
            <p className="text-[11px] text-skin-dark">{t(mode === 'routes' ? 'trade.footnoteRoutes' : 'trade.footnoteStorage')}</p>
          )}
        </>
      )}
    </div>
  )
}

function HubSelect({ label, value, hubs, onChange }: {
  label: string
  value: string
  hubs: HubBook[]
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <label className="flex items-center gap-1.5 text-[11px] text-skin-muted">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-dark-bg border border-dark-border rounded px-1.5 py-1 text-xs text-skin-base max-w-[12rem]
          focus:outline-none focus:border-dark-gold/50"
      >
        <option value="">{t('trade.allHubs')}</option>
        {hubs.map((h) => (
          <option key={h.id} value={h.id}>{hubLabel(h)}</option>
        ))}
      </select>
    </label>
  )
}

interface TableProps<K extends string, R> {
  rows: R[]
  hubById: Map<string, HubBook>
  nameOf: (x: Named) => string
  sort: { key: K; desc: boolean }
  onSort: (key: K) => void
  open: string | null
  setOpen: (key: string | null) => void
  locale: string
}

function RoutesTable({ rows, hubById, riskIndex, nameOf, sort, onSort, open, setOpen, locale }:
  TableProps<RouteSort, TradeRoute> & { riskIndex: StatsIndex | null }) {
  const { t } = useTranslation()
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-dark-card">
            <tr className="text-skin-muted border-b border-dark-border">
              <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
              <th className="text-left font-normal px-2 py-2">{t('trade.colRoute')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('trade.qtyHint')}>{t('trade.colQty')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('trade.buyHint')}>{t('trade.colBuy')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('trade.sellHint')}>{t('trade.colSell')}</th>
              <SortHeader label={t('trade.colProfit')} hint={t('trade.profitHint')} active={sort.key === 'profit'} desc={sort.desc} onClick={() => onSort('profit')} />
              <SortHeader label={t('trade.colRoi')} hint={t('trade.roiHint')} active={sort.key === 'roi'} desc={sort.desc} onClick={() => onSort('roi')} />
              <SortHeader label={t('trade.colPerUnit')} hint={t('trade.perUnitHint')} active={sort.key === 'perUnit'} desc={sort.desc} onClick={() => onSort('perUnit')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const key = `${r.code}|${r.from}|${r.to}`
              const expanded = open === key
              const name = nameOf(r.item)
              const qtyUnit = r.item.pieces ? t('market.pcs') : t('market.kg')
              const stale = isStale(r.oldestAt)
              // Statistika yuklanmaguncha — oddiy "eski narx" belgisi
              const risk = stale && riskIndex ? routeRisk(r, hubById, riskIndex) : null
              return (
                <Fragment key={key}>
                  <tr
                    onClick={() => setOpen(expanded ? null : key)}
                    className={`cursor-pointer border-b border-dark-border/40 transition-colors ${
                      expanded ? 'bg-dark-gold/10' : 'hover:bg-dark-hover'
                    }`}
                  >
                    <td className={`px-3 py-1.5 border-l-2 ${expanded ? 'border-dark-gold' : 'border-transparent'}`}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={(e) => { e.stopPropagation(); setOpen(expanded ? null : key) }}
                        className="flex items-center gap-2 text-left text-skin-base focus:outline-none focus-visible:text-dark-gold"
                      >
                        {expanded ? <ChevronDown size={12} className="text-skin-dark" /> : <ChevronRight size={12} className="text-skin-dark" />}
                        <ItemImageIcon imageUrl={r.item.imageUrl} alt={name} size={20} />
                        <span className="truncate">{name}</span>
                      </button>
                    </td>
                    <td className="px-2 py-1.5 text-[11px] text-skin-muted">
                      <span className="inline-flex items-center gap-1 whitespace-nowrap">
                        {stale && !risk && (
                          <span title={t('trade.staleRoute')} className="inline-flex">
                            <AlertTriangle size={10} className="text-amber-400" aria-hidden="true" />
                            <span className="sr-only">{t('trade.staleRoute')}</span>
                          </span>
                        )}
                        {hubLabel(hubById.get(r.from))}
                        <ArrowRight size={10} className="text-skin-dark" aria-hidden="true" />
                        {hubLabel(hubById.get(r.to))}
                        {risk && <RiskBadge stability={risk.stability} />}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-skin-base whitespace-nowrap">
                      {formatKg(r.qty, locale)} <span className="text-[10px] text-skin-dark">{qtyUnit}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted">{formatPrice(r.cost / r.qty, locale)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted">{formatPrice(r.revenue / r.qty, locale)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-green-400">{formatSigned(r.profit, locale)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-green-400">{formatSignedPct(r.roi, locale)}%</td>
                    <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap text-green-400">{formatSigned(r.perUnit, locale)}</td>
                  </tr>
                  {expanded && (
                    <tr className="border-b border-dark-border/40 bg-dark-bg/40">
                      <td colSpan={8} className="px-3 py-3">
                        <RouteDetails route={r} hubById={hubById} risk={risk} locale={locale} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-skin-dark">{t('trade.noRoutes')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const RISK_STYLE: Record<Stability, { icon: typeof Clock; className: string }> = {
  stable: { icon: ShieldCheck, className: 'text-green-400 bg-green-500/10 border-green-500/30' },
  volatile: { icon: AlertTriangle, className: 'text-amber-400 bg-amber-500/10 border-amber-500/30' },
  unknown: { icon: Clock, className: 'text-skin-muted bg-dark-hover border-dark-border' },
}
const RISK_LABEL: Record<Stability, string> = { stable: 'trade.riskStable', volatile: 'trade.riskVolatile', unknown: 'trade.riskUnknown' }
const RISK_HINT: Record<Stability, string> = {
  stable: 'trade.riskStableHint', volatile: 'trade.riskVolatileHint', unknown: 'trade.riskUnknownHint',
}

/** Eski narxli yo'l: narx qanchalik ishonchli (izohda — mezon). */
function RiskBadge({ stability }: { stability: Stability }) {
  const { t } = useTranslation()
  const { icon: Icon, className } = RISK_STYLE[stability]
  const hint = `${t('trade.staleRoute')}. ${t(RISK_HINT[stability], {
    days: RISK_DAYS, pct: Math.round(STABLE_SPREAD * 100), hours: MIN_SEEN_HOURS,
  })}`
  return (
    <span
      title={hint}
      data-testid="route-risk"
      data-stability={stability}
      className={`ml-1 inline-flex items-center gap-0.5 rounded border px-1 text-[10px] leading-4 ${className}`}
    >
      <Icon size={9} aria-hidden="true" />
      {t(RISK_LABEL[stability])}
      <span className="sr-only">{hint}</span>
    </span>
  )
}

function RouteDetails({ route: r, hubById, risk, locale }: {
  route: TradeRoute
  hubById: Map<string, HubBook>
  risk: RouteRisk | null
  locale: string
}) {
  const { t } = useTranslation()
  const unit = r.item.pieces ? t('market.unitPcs') : t('market.unit')
  const m = r.match
  // Narx qancha muddat kuzatilgani: daqiqa, soat yoki kun
  const span = (hours: number) => {
    const n = (v: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(v)
    if (hours < 1) return t('trade.spanMinutes', { n: n(Math.max(1, hours * 60)) })
    if (hours < 48) return t('trade.spanHours', { n: n(hours) })
    return t('trade.spanDays', { n: n(hours / 24) })
  }
  return (
    <div className="space-y-2 text-[11px] text-skin-muted">
      <p>
        {t('trade.buyDetail', {
          hub: hubLabel(hubById.get(r.from)),
          orders: m.buyOrders,
          range: priceRange(m.buyFrom, m.buyTo, locale),
          unit,
          total: formatPrice(r.cost, locale),
        })}
      </p>
      <p>
        {t('trade.sellDetail', {
          hub: hubLabel(hubById.get(r.to)),
          orders: m.sellOrders,
          range: priceRange(m.sellFrom, m.sellTo, locale),
          unit,
          total: formatPrice(r.revenue, locale),
        })}
      </p>
      {[r.from, r.to].map((id) => {
        const h = hubById.get(id)
        if (!h || !isStale(h.capturedAt)) return null
        const side = risk?.sides.find((s) => s.hubId === id)
        return (
          <Fragment key={id}>
            <p className="text-amber-400">
              {t('trade.staleHub', { hub: hubLabel(h), ago: h.capturedAt ? relativeTime(h.capturedAt, locale) : '—' })}
            </p>
            {side && (
              <p data-testid="risk-side">
                {side.low != null && side.high != null
                  ? t(side.side === 'bid' ? 'trade.riskSideBid' : 'trade.riskSideAsk', {
                    days: RISK_DAYS,
                    hub: hubLabel(h),
                    low: formatPrice(side.low, locale),
                    high: formatPrice(side.high, locale),
                    unit,
                    span: span(side.hours),
                  })
                  : t('trade.riskNoHistory', { hub: hubLabel(h), days: RISK_DAYS })}
              </p>
            )}
          </Fragment>
        )
      })}
      {risk && risk.worstProfit != null && risk.worstProfit < r.profit - 0.005 && (
        <p data-testid="risk-worst" className={risk.worstProfit < 0 ? 'text-red-400' : ''}>
          {t('trade.riskWorst', { days: RISK_DAYS, profit: formatSigned(risk.worstProfit, locale) })}
        </p>
      )}
      <div className="flex flex-wrap gap-4">
        <Link to={marketLink(r.from, r.code)} className="inline-flex items-center gap-1 hover:text-dark-gold">
          {t('trade.openMarketAt', { hub: hubLabel(hubById.get(r.from)) })} <ExternalLink size={11} />
        </Link>
        <Link to={marketLink(r.to, r.toCode)} className="inline-flex items-center gap-1 hover:text-dark-gold">
          {t('trade.openMarketAt', { hub: hubLabel(hubById.get(r.to)) })} <ExternalLink size={11} />
        </Link>
      </div>
    </div>
  )
}

function SalesTable({ rows, hubById, nameOf, sort, onSort, open, setOpen, locale }: TableProps<SaleSort, StorageSale>) {
  const { t } = useTranslation()
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-dark-card">
            <tr className="text-skin-muted border-b border-dark-border">
              <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
              <th className="text-left font-normal px-2 py-2">{t('trade.colStorage')}</th>
              <th className="text-right font-normal px-2 py-2">{t('trade.colAmount')}</th>
              <th className="text-left font-normal px-2 py-2">{t('trade.colBestHub')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('trade.sellableHint')}>{t('trade.colSellable')}</th>
              <SortHeader label={t('trade.colRevenue')} hint={t('trade.revenueHint')} active={sort.key === 'revenue'} desc={sort.desc} onClick={() => onSort('revenue')} />
              <th className="text-right font-normal px-2 py-2" title={t('trade.localHint')}>{t('trade.colLocal')}</th>
              <SortHeader label={t('trade.colGain')} hint={t('trade.gainHint')} active={sort.key === 'gain'} desc={sort.desc} onClick={() => onSort('gain')} />
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const key = `${s.baseId}|${s.item.code}`
              const expanded = open === key
              const name = nameOf(s.item)
              const qtyUnit = s.item.pieces ? t('market.pcs') : t('market.kg')
              const best = s.options[0]
              const bestHub = hubById.get(best.hub)
              const partial = best.sale.qty < s.item.amountKg - 1e-6
              return (
                <Fragment key={key}>
                  <tr
                    onClick={() => setOpen(expanded ? null : key)}
                    className={`cursor-pointer border-b border-dark-border/40 transition-colors ${
                      expanded ? 'bg-dark-gold/10' : 'hover:bg-dark-hover'
                    }`}
                  >
                    <td className={`px-3 py-1.5 border-l-2 ${expanded ? 'border-dark-gold' : 'border-transparent'}`}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={(e) => { e.stopPropagation(); setOpen(expanded ? null : key) }}
                        className="flex items-center gap-2 text-left text-skin-base focus:outline-none focus-visible:text-dark-gold"
                      >
                        {expanded ? <ChevronDown size={12} className="text-skin-dark" /> : <ChevronRight size={12} className="text-skin-dark" />}
                        <ItemImageIcon imageUrl={s.item.imageUrl} alt={name} size={20} />
                        <span className="truncate">{name}</span>
                      </button>
                    </td>
                    <td className="px-2 py-1.5 text-[11px] text-skin-muted whitespace-nowrap">
                      {s.baseName || hubLabel({ id: s.baseId, name: null })}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted whitespace-nowrap">
                      {formatKg(s.item.amountKg, locale)} <span className="text-[10px] text-skin-dark">{qtyUnit}</span>
                    </td>
                    <td className="px-2 py-1.5 text-[11px] text-skin-base whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        {isStale(best.capturedAt) && (
                          <span title={t('trade.staleRoute')} className="inline-flex">
                            <AlertTriangle size={10} className="text-amber-400" aria-hidden="true" />
                            <span className="sr-only">{t('trade.staleRoute')}</span>
                          </span>
                        )}
                        {hubLabel(bestHub)}
                      </span>
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${partial ? 'text-amber-400' : 'text-skin-base'}`}
                      title={partial ? t('trade.partial', { qty: formatKg(best.sale.qty, locale), total: formatKg(s.item.amountKg, locale), unit: qtyUnit }) : undefined}
                    >
                      {formatKg(best.sale.qty, locale)}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-skin-base whitespace-nowrap">{formatPrice(best.sale.revenue, locale)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted whitespace-nowrap">
                      {s.local ? formatPrice(s.local.revenue, locale) : (
                        <span className="text-skin-dark" title={t('trade.noLocalMarket')}>—</span>
                      )}
                    </td>
                    <td className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${s.gain != null && s.gain > 0.005 ? 'text-green-400' : 'text-skin-dark'}`}>
                      {formatSigned(s.gain, locale)}
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="border-b border-dark-border/40 bg-dark-bg/40">
                      <td colSpan={8} className="px-3 py-3">
                        <SaleOptions sale={s} hubById={hubById} locale={locale} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-skin-dark">{t('market.noMatch')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SaleOptions({ sale: s, hubById, locale }: { sale: StorageSale; hubById: Map<string, HubBook>; locale: string }) {
  const { t } = useTranslation()
  const qtyUnit = s.item.pieces ? t('market.pcs') : t('market.kg')
  const priceUnit = s.item.pieces ? t('market.unitPcs') : t('market.unit')
  return (
    <div className="space-y-2">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="text-skin-dark">
            <th className="text-left font-normal pb-1">{t('trade.colHub')}</th>
            <th className="text-right font-normal pb-1">{t('trade.colSellable')}</th>
            <th className="text-right font-normal pb-1">{t('trade.colRevenue')}</th>
            <th className="text-right font-normal pb-1" title={t('trade.avgHint')}>{t('trade.colAvg')}</th>
            <th className="text-right font-normal pb-1">{t('trade.colLowest')}</th>
            <th className="text-right font-normal pb-1" title={t('trade.gainHint')}>{t('trade.colGain')}</th>
            <th className="text-right font-normal pb-1 pl-3">{t('trade.colUpdated')}</th>
          </tr>
        </thead>
        <tbody>
          {s.options.map((o) => {
            const h = hubById.get(o.hub)
            const stale = isStale(o.capturedAt)
            return (
              <tr key={o.hub} className="border-t border-dark-border/30">
                <td className="py-1">
                  <Link to={marketLink(o.hub, s.item.code)} className="text-skin-base hover:text-dark-gold">
                    {hubLabel(h)}
                  </Link>
                  {o.hub === s.baseId && <span className="text-skin-dark"> · {t('trade.here')}</span>}
                </td>
                <td className="py-1 text-right tabular-nums text-skin-muted whitespace-nowrap">{formatKg(o.sale.qty, locale)} {qtyUnit}</td>
                <td className="py-1 text-right tabular-nums text-skin-base">{formatPrice(o.sale.revenue, locale)}</td>
                <td className="py-1 text-right tabular-nums text-skin-muted whitespace-nowrap">
                  {formatPrice(o.sale.revenue / o.sale.qty, locale)} <span className="text-skin-dark">{priceUnit}</span>
                </td>
                <td className="py-1 text-right tabular-nums text-skin-muted">{formatPrice(o.sale.lowest, locale)}</td>
                <td className={`py-1 text-right tabular-nums ${o.gain != null && o.gain > 0.005 ? 'text-green-400' : 'text-skin-dark'}`}>
                  {formatSigned(o.gain, locale)}
                </td>
                <td className={`py-1 pl-3 text-right whitespace-nowrap ${stale ? 'text-amber-400' : 'text-skin-dark'}`}>
                  {o.capturedAt ? relativeTime(o.capturedAt, locale) : '—'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {s.local == null && <p className="text-[11px] text-skin-dark">{t('trade.noLocalMarket')}</p>}
    </div>
  )
}

function priceRange(a: number, b: number, locale: string): string {
  return a === b ? formatPrice(a, locale) : `${formatPrice(a, locale)}–${formatPrice(b, locale)}`
}

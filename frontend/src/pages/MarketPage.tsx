import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, CandlestickChart, Coins, ExternalLink, LogIn, Route, Search, Table2, LineChart,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useLocalizedField } from '../hooks/useLanguage'
import { useMarketBases, useMarketHistory, useMarketLatest } from '../hooks/useMarket'
import { useNow } from '../hooks/useNow'
import type { MarketItemPrice, MarketOrder } from '../api/market'
import ChangeCell from '../components/market/ChangeCell'
import PriceHistoryChart, { SERIES_COLORS } from '../components/market/PriceHistoryChart'
import MarketRecorderPanel from '../components/market/MarketRecorderPanel'
import PriceMoversPanel from '../components/market/PriceMoversPanel'
import MyPriceAlerts from '../components/market/MyPriceAlerts'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import Spinner from '../components/ui/Spinner'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'
import {
  formatKg, formatPrice, humanizeCode, intlLocale, isLive, laterIso, percentChange, relativeTime,
} from '../utils/market'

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

  const latest = useMarketLatest(user ? baseId : null)
  const items = useMemo(() => latest.data?.items ?? [], [latest.data])
  const itemCode = params.get('item') && items.some((i) => i.code === params.get('item'))
    ? params.get('item')
    : items[0]?.code ?? null
  const selected = items.find((i) => i.code === itemCode) ?? null
  // Bloklar, modullar o'yinda dona bilan sanaladi; xomashyo va materiallar — kg
  const qtyUnit = selected?.pieces ? t('market.pcs') : t('market.kg')
  const history = useMarketHistory(user ? baseId : null, itemCode, days)

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value == null) next.delete(key)
    else next.set(key, value)
    if (key === 'base') next.delete('item')
    setParams(next, { replace: true })
  }

  const nameOf = (it: MarketItemPrice) => (it.itemId && getField(it, 'name')) || humanizeCode(it.code)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return items
    return items.filter((it) => nameOf(it).toLowerCase().includes(q) || it.code.toLowerCase().includes(q))
    // nameOf getField'ga bog'liq — til almashsa qayta hisoblanadi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, getField])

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
  const snap = latest.data
  const snapSeenAt = laterIso(snap?.seenAt, snap?.capturedAt)
  const snapLive = isLive(snapSeenAt, now)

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

          {snap?.capturedAt && (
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

          {latest.isLoading ? (
            <div className="flex justify-center py-16"><Spinner /></div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2 items-start">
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
                        return (
                          <tr
                            key={it.code}
                            onClick={() => setParam('item', it.code)}
                            className={`cursor-pointer border-b border-dark-border/40 transition-colors ${
                              active ? 'bg-dark-gold/10' : 'hover:bg-dark-hover'
                            }`}
                          >
                            <td className={`px-3 py-1.5 border-l-2 ${active ? 'border-dark-gold' : 'border-transparent'}`}>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setParam('item', it.code) }}
                                className="flex items-center gap-2 text-left text-skin-base focus:outline-none focus-visible:text-dark-gold"
                              >
                                <ItemImageIcon imageUrl={it.imageUrl} alt={nameOf(it)} size={20} fallbackColor={DEFAULT_CATEGORY_COLOR} />
                                <span className="truncate">{nameOf(it)}</span>
                              </button>
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-base">{formatPrice(it.bestAsk, locale)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-skin-base">{formatPrice(it.bestBid, locale)}</td>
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
              </div>

              {/* Tanlangan item: tarix va order kitobi */}
              {selected && (
                <div className="space-y-4 xl:sticky xl:top-4">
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
                        sub={`${t('market.onSale')}: ${formatKg(selected.askVolumeKg, locale)} ${qtyUnit}`}
                        color={SERIES_COLORS.ask}
                      />
                      <StatTile
                        label={t('market.bidLong')}
                        value={formatPrice(selected.bestBid, locale)}
                        unit={selected.pieces ? t('market.unitPcs') : t('market.unit')}
                        sub={`${t('market.wanted')}: ${formatKg(selected.bidVolumeKg, locale)} ${qtyUnit}`}
                        color={SERIES_COLORS.bid}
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
                        />
                      )}
                    </div>
                  </div>

                  <div className="panel p-4">
                    <h3 className="text-xs text-skin-base mb-3">{t('market.orderBook')}</h3>
                    <div className="grid sm:grid-cols-2 gap-4">
                      <OrderList title={t('market.askLong')} color={SERIES_COLORS.ask} orders={selected.asks} pieces={selected.pieces} locale={locale} />
                      <OrderList title={t('market.bidLong')} color={SERIES_COLORS.bid} orders={selected.bids} pieces={selected.pieces} locale={locale} />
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

function StatTile({ label, value, unit, sub, color }: {
  label: string
  value: string
  unit: string
  sub: string
  color: string
}) {
  return (
    <div className="rounded-lg border border-dark-border bg-dark-bg/60 px-3 py-2">
      <div className="text-[10px] text-skin-muted flex items-center">
        <SeriesKey color={color} />
        {label}
      </div>
      <div className="text-lg font-semibold text-skin-base mt-0.5">{value} <span className="text-[10px] font-normal text-skin-dark">{unit}</span></div>
      <div className="text-[10px] text-skin-dark">{sub}</div>
    </div>
  )
}

function OrderList({ title, color, orders, pieces, locale }: {
  title: string
  color: string
  orders: MarketOrder[]
  pieces: boolean
  locale: string
}) {
  const { t } = useTranslation()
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
            {orders.slice(0, BOOK_ROWS).map((o, i) => (
              <tr key={i} className="border-t border-dark-border/30">
                <td className="py-0.5 tabular-nums text-skin-base">{formatPrice(o.price, locale)}</td>
                <td className="py-0.5 text-right tabular-nums text-skin-muted">{formatKg(o.amountKg, locale)}</td>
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
    </div>
  )
}

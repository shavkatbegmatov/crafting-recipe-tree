import { Fragment, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronRight, Coins, ExternalLink, LogIn, Search,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useLocalizedField } from '../hooks/useLanguage'
import { useCategories, useItems } from '../hooks/useItems'
import { useMarketBases, useMarketLatest } from '../hooks/useMarket'
import { useRecipeBook } from '../hooks/useRecipeBook'
import type { CraftItem } from '../api/types'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import Spinner from '../components/ui/Spinner'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'
import { formatTime } from '../utils/formatTime'
import { formatKg, formatPrice, intlLocale, relativeTime } from '../utils/market'
import {
  buildProfitItems, computeCosts, ingredientLines, profitRows, sortRows, WIDE_SPREAD,
  type ItemCost, type PriceSide, type ProfitItem, type ProfitRow, type SortKey,
} from '../utils/craftProfit'

const side = (v: string | null, fallback: PriceSide): PriceSide => (v === 'ask' || v === 'bid' ? v : fallback)

/**
 * Craft foydasi: tanlangan habdagi market narxlari va retseptlar bo'yicha har bir yasaladigan
 * item tannarxi, sotish narxi, foydasi va soatlik foydasi. Ingredient bozordan olinadi yoki
 * yasaladi — qaysi biri arzon bo'lsa (hisob: utils/craftProfit.ts).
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

  const bases = useMarketBases(!!user)
  const baseId = params.get('base') ?? bases.data?.[0]?.id ?? null
  const buySide = side(params.get('buy'), 'ask')
  const sellSide = side(params.get('sell'), 'ask')
  const latest = useMarketLatest(user ? baseId : null)
  const items = useItems()
  const recipes = useRecipeBook()
  const categories = useCategories()

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    next.set(key, value)
    setParams(next, { replace: true })
  }

  const itemById = useMemo(() => new Map((items.data ?? []).map((it) => [it.id, it])), [items.data])
  const colorOf = (it: CraftItem | undefined) =>
    categories.data?.find((c) => c.code === it?.categoryCode)?.color || DEFAULT_CATEGORY_COLOR
  const nameOf = (id: number) => {
    const it = itemById.get(id)
    return it ? getField(it, 'name') || it.name : `#${id}`
  }

  const profitItems = useMemo(
    () => buildProfitItems(items.data ?? [], recipes.data ?? [], latest.data?.items ?? []),
    [items.data, recipes.data, latest.data],
  )
  const costs = useMemo(() => computeCosts(profitItems, buySide), [profitItems, buySide])
  const rows = useMemo(() => profitRows(profitItems, costs, sellSide), [profitItems, costs, sellSide])
  const profitItemById = useMemo(() => new Map(profitItems.map((p) => [p.id, p])), [profitItems])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = rows.filter((r) => {
      if (onlyProfitable && !(r.profit != null && r.profit > 0)) return false
      if (!q) return true
      const it = itemById.get(r.id)
      return nameOf(r.id).toLowerCase().includes(q) || (it?.gameCode ?? '').toLowerCase().includes(q)
    })
    return sortRows(filtered, sort.key, sort.desc)
    // nameOf getField'ga bog'liq — til almashsa qayta hisoblanadi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, search, onlyProfitable, sort, itemById, getField])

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

  const loading = bases.isLoading || latest.isLoading || items.isLoading || recipes.isLoading
  const failed = bases.isError || latest.isError || items.isError || recipes.isError
  const noBases = bases.isSuccess && bases.data.length === 0
  const snap = latest.data
  const priced = rows.filter((r) => r.profit != null).length
  const profitable = rows.filter((r) => r.profit != null && r.profit > 0).length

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
              {bases.data?.map((b) => (
                <Chip key={b.id} active={b.id === baseId} onClick={() => setParam('base', b.id)} title={b.id}>
                  {b.name || b.id.slice(0, 8)}
                </Chip>
              ))}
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
            <Chip active={onlyProfitable} onClick={() => setOnlyProfitable((v) => !v)}>
              {t('profit.onlyProfitable')}
            </Chip>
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
            <p className="text-[11px] text-skin-muted">
              {t('market.updated', {
                ago: relativeTime(snap.capturedAt, locale),
                time: new Date(snap.capturedAt).toLocaleString(locale),
              })}
              {' · '}
              {t('profit.summary', { count: rows.length, priced, profitable })}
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
                      <SortHeader label={t('profit.colCost')} hint={t('profit.costHint')} active={sort.key === 'craft'} desc={sort.desc} onClick={() => toggleSort('craft')} />
                      <th className="text-right font-normal px-2 py-2" title={t('profit.sellHint')}>{t('profit.colSell')}</th>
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
                              </button>
                            </td>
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
                          {expanded && (
                            <tr className="border-b border-dark-border/40 bg-dark-bg/40">
                              <td colSpan={6} className="px-3 py-3">
                                <Breakdown
                                  row={r}
                                  item={profitItemById.get(r.id)!}
                                  craftItem={it}
                                  costs={costs}
                                  itemById={itemById}
                                  nameOf={nameOf}
                                  colorOf={colorOf}
                                  baseId={baseId}
                                  sellSide={sellSide}
                                  locale={locale}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                    {visible.length === 0 && (
                      <tr><td colSpan={6} className="px-3 py-8 text-center text-skin-dark">{t('market.noMatch')}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <p className="text-[11px] text-skin-dark">{t('profit.footnote')}</p>
        </>
      )}
    </div>
  )
}

function Breakdown({ row, item, craftItem, costs, itemById, nameOf, colorOf, baseId, sellSide, locale }: {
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
                  {l.source === 'craft' ? t('profit.sourceCraft') : l.source === 'buy' ? t('profit.sourceBuy') : (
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

function Chip({ active, onClick, title, children }: {
  active: boolean
  onClick: () => void
  title?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
        active
          ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
          : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
      }`}
    >
      {children}
    </button>
  )
}

function SortHeader({ label, hint, active, desc, onClick }: {
  label: string
  hint: string
  active: boolean
  desc: boolean
  onClick: () => void
}) {
  const Icon = desc ? ArrowDown : ArrowUp
  return (
    <th className="text-right font-normal px-2 py-2" title={hint} aria-sort={active ? (desc ? 'descending' : 'ascending') : 'none'}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-0.5 hover:text-skin-base ${active ? 'text-dark-gold' : ''}`}
      >
        {label}
        {active && <Icon size={11} aria-hidden="true" />}
      </button>
    </th>
  )
}

function tone(v: number | null): string {
  if (v == null) return 'text-skin-dark'
  if (v > 0) return 'text-green-400'
  if (v < 0) return 'text-red-400'
  return 'text-skin-muted'
}

function formatSigned(v: number | null, locale: string): string {
  if (v == null) return '—'
  const digits = Math.abs(v) >= 1000 ? 0 : 2
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero',
  }).format(v)
}

function formatSignedPct(v: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1, signDisplay: 'exceptZero',
  }).format(v)
}

function formatRatio(v: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: v >= 10 ? 0 : 1 }).format(v)
}

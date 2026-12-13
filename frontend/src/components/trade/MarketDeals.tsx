import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import SortHeader from '../ui/SortHeader'
import Spinner from '../ui/Spinner'
import type { GameStorage } from '../../api/gameStorage'
import type { MarketItemPrice } from '../../api/market'
import { useMarketStats } from '../../hooks/useMarket'
import {
  cheapDeals, flipDeals, MIN_STATS_HOURS, richBids, type CheapDeal, type DealBase, type FlipDeal, type RichBid,
} from '../../utils/deals'
import { formatKg, formatPrice, formatSigned, formatSignedPct } from '../../utils/market'
import { hubLabel, sortByKey, STALE_HOURS, type HubBook } from '../../utils/trade'

type Kind = 'cheap' | 'rich' | 'flip'
const KINDS: Kind[] = ['cheap', 'rich', 'flip']
const FOOTNOTES: Record<Kind, string> = {
  cheap: 'deals.footnoteCheap',
  rich: 'deals.footnoteRich',
  flip: 'deals.footnoteFlip',
}
const THRESHOLDS = [5, 10, 20]
const PERIODS = [3, 7, 14]
const DEFAULT_PCT = 10
const DEFAULT_DAYS = 7

const pick = <T extends number | string>(v: string | null, options: readonly T[], fallback: T): T => {
  const found = options.find((o) => String(o) === v)
  return found ?? fallback
}

const marketLink = (base: string, code: string) =>
  `/market?base=${encodeURIComponent(base)}&item=${encodeURIComponent(code)}`

interface Sort<K extends string> {
  key: K
  desc: boolean
}

/**
 * Foydali savdolar (hisob: utils/deals.ts): joriy narxlar habning odatiy narxi bilan
 * solishtiriladi — odatdagidan arzon sotilayotgan, qimmat sotib olinayotgan itemlar va bitta
 * habda ordermen olib-sotish. Tur, chegara va davr URL'da (`deal`, `pct`, `days`).
 */
export default function MarketDeals({ hubs, storages, nameOf, matches, locale }: {
  hubs: HubBook[]
  storages: GameStorage[]
  nameOf: (m: MarketItemPrice) => string
  matches: (m: MarketItemPrice) => boolean
  locale: string
}) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const kind = pick(params.get('deal'), KINDS, 'cheap')
  const minPct = pick(params.get('pct'), THRESHOLDS, DEFAULT_PCT)
  const days = pick(params.get('days'), PERIODS, DEFAULT_DAYS)
  const [activeOnly, setActiveOnly] = useState(true)
  const [cheapSort, setCheapSort] = useState<Sort<'upside' | 'discount'>>({ key: 'upside', desc: true })
  const [richSort, setRichSort] = useState<Sort<'extra' | 'premium'>>({ key: 'extra', desc: true })
  const [flipSort, setFlipSort] = useState<Sort<'margin' | 'perUnit' | 'moves'>>({ key: 'margin', desc: true })

  const stats = useMarketStats(true, days)

  const setParam = (key: string, value: string | number, fallback: string | number) => {
    const next = new URLSearchParams(params)
    if (value === fallback) next.delete(key)
    else next.set(key, String(value))
    setParams(next, { replace: true })
  }

  const data = useMemo(() => stats.data ?? [], [stats.data])
  const cheap = useMemo(() => cheapDeals(hubs, data, minPct).filter((d) => matches(d.item)), [hubs, data, minPct, matches])
  const rich = useMemo(
    () => richBids(hubs, data, storages, minPct).filter((d) => matches(d.item)),
    [hubs, data, storages, minPct, matches],
  )
  const flip = useMemo(
    () => flipDeals(hubs, data, minPct, activeOnly).filter((d) => matches(d.item)),
    [hubs, data, minPct, activeOnly, matches],
  )
  const hubsWithHistory = data.filter((h) => h.hours >= MIN_STATS_HOURS).length

  const toggle = <K extends string>(set: (f: (s: Sort<K>) => Sort<K>) => void) => (key: K) =>
    set((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }))

  const filters = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {KINDS.map((k) => (
          <Chip key={k} active={kind === k} onClick={() => setParam('deal', k, 'cheap')} title={t(`deals.${k}Hint`)}>
            {t(`deals.${k}`)}
          </Chip>
        ))}
      </div>
      <div className="flex items-center gap-1.5" title={t('deals.thresholdHint')}>
        <span className="text-[11px] text-skin-muted mr-1">{t('deals.threshold')}</span>
        {THRESHOLDS.map((p) => (
          <Chip key={p} active={minPct === p} onClick={() => setParam('pct', p, DEFAULT_PCT)}>
            {t('deals.thresholdValue', { pct: p })}
          </Chip>
        ))}
      </div>
      <div className="flex items-center gap-1.5" title={t('deals.periodHint')}>
        <span className="text-[11px] text-skin-muted mr-1">{t('deals.period')}</span>
        {PERIODS.map((d) => (
          <Chip key={d} active={days === d} onClick={() => setParam('days', d, DEFAULT_DAYS)}>
            {t('deals.days', { n: d })}
          </Chip>
        ))}
      </div>
      {kind === 'flip' && (
        <Chip active={activeOnly} onClick={() => setActiveOnly((v) => !v)} title={t('deals.activeOnlyHint')}>
          {t('deals.activeOnly')}
        </Chip>
      )}
    </div>
  )

  let body: ReactNode
  if (stats.isLoading) {
    body = <div className="flex justify-center py-16"><Spinner /></div>
  } else if (stats.isError) {
    body = <div className="panel py-10 text-center text-sm text-red-400">{t('deals.statsFailed')}</div>
  } else if (kind === 'cheap') {
    const cost = cheap.reduce((s, d) => s + d.cost, 0)
    const upside = cheap.reduce((s, d) => s + d.upside, 0)
    body = (
      <>
        <Summary>
          {t('deals.summaryCheap', { count: cheap.length, cost: formatPrice(cost, locale), upside: formatPrice(upside, locale) })}
        </Summary>
        <DealTable
          rows={sortByKey(cheap, (d) => d[cheapSort.key], cheapSort.desc)}
          hubs={hubs}
          nameOf={nameOf}
          head={(
            <>
              <th className="text-right font-normal px-2 py-2" title={t('deals.nowAskHint')}>{t('deals.colNow')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('deals.typicalAskHint', { days })}>{t('deals.colTypical')}</th>
              <SortHeader label={t('deals.colDiscount')} hint={t('deals.discountHint')} active={cheapSort.key === 'discount'} desc={cheapSort.desc} onClick={() => toggle(setCheapSort)('discount')} />
              <th className="text-right font-normal px-2 py-2" title={t('deals.qtyCheapHint')}>{t('deals.colQtyCheap')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('deals.costHint')}>{t('deals.colCost')}</th>
              <SortHeader label={t('deals.colUpside')} hint={t('deals.upsideHint')} active={cheapSort.key === 'upside'} desc={cheapSort.desc} onClick={() => toggle(setCheapSort)('upside')} />
            </>
          )}
          cells={(d: CheapDeal) => (
            <>
              <Num className="text-green-400">{formatPrice(d.ask, locale)}</Num>
              <Num className="text-skin-muted">{formatPrice(d.typical, locale)}</Num>
              <Num className="text-green-400">{formatSignedPct(-d.discount, locale)}%</Num>
              <Qty qty={d.qty} item={d.item} locale={locale} />
              <Num className="text-skin-muted">{d.qty > 0 ? formatPrice(d.cost, locale) : '—'}</Num>
              <Num className="text-green-400">{d.qty > 0 ? formatSigned(d.upside, locale) : '—'}</Num>
            </>
          )}
          cols={6}
        />
      </>
    )
  } else if (kind === 'rich') {
    const withStock = rich.filter((d) => d.stock != null).length
    body = (
      <>
        <Summary>{t('deals.summaryRich', { count: rich.length, stock: withStock })}</Summary>
        <DealTable
          rows={sortByKey(rich, (d) => d[richSort.key], richSort.desc)}
          hubs={hubs}
          nameOf={nameOf}
          head={(
            <>
              <th className="text-right font-normal px-2 py-2" title={t('deals.nowBidHint')}>{t('deals.colNow')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('deals.typicalBidHint', { days })}>{t('deals.colTypical')}</th>
              <SortHeader label={t('deals.colPremium')} hint={t('deals.premiumHint')} active={richSort.key === 'premium'} desc={richSort.desc} onClick={() => toggle(setRichSort)('premium')} />
              <th className="text-right font-normal px-2 py-2" title={t('deals.qtyRichHint')}>{t('deals.colQtyRich')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('deals.revenueHint')}>{t('deals.colRevenue')}</th>
              <SortHeader label={t('deals.colExtra')} hint={t('deals.extraHint')} active={richSort.key === 'extra'} desc={richSort.desc} onClick={() => toggle(setRichSort)('extra')} />
              <th className="text-right font-normal px-2 py-2" title={t('deals.stockHint')}>{t('deals.colStock')}</th>
            </>
          )}
          cells={(d: RichBid) => (
            <>
              <Num className="text-dark-gold">{formatPrice(d.bid, locale)}</Num>
              <Num className="text-skin-muted">{formatPrice(d.typical, locale)}</Num>
              <Num className="text-dark-gold">{formatSignedPct(d.premium, locale)}%</Num>
              <Qty qty={d.qty} item={d.item} locale={locale} />
              <Num className="text-skin-muted">{d.qty > 0 ? formatPrice(d.revenue, locale) : '—'}</Num>
              <Num className="text-green-400">{d.qty > 0 ? formatSigned(d.extra, locale) : '—'}</Num>
              <Qty qty={d.stock ?? 0} item={d.item} locale={locale} highlight />
            </>
          )}
          cols={7}
        />
      </>
    )
  } else {
    body = (
      <>
        <Summary>{t('deals.summaryFlip', { count: flip.length })}</Summary>
        <DealTable
          rows={sortByKey(flip, (d) => d[flipSort.key], flipSort.desc)}
          hubs={hubs}
          nameOf={nameOf}
          head={(
            <>
              <th className="text-right font-normal px-2 py-2" title={t('deals.buyAtHint')}>{t('deals.colBuyAt')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('deals.sellAtHint')}>{t('deals.colSellAt')}</th>
              <SortHeader label={t('deals.colMargin')} hint={t('deals.marginHint')} active={flipSort.key === 'margin'} desc={flipSort.desc} onClick={() => toggle(setFlipSort)('margin')} />
              <SortHeader label={t('deals.colPerUnit')} hint={t('deals.perUnitHint')} active={flipSort.key === 'perUnit'} desc={flipSort.desc} onClick={() => toggle(setFlipSort)('perUnit')} />
              <SortHeader label={t('deals.colActivity')} hint={t('deals.activityColHint', { days })} active={flipSort.key === 'moves'} desc={flipSort.desc} onClick={() => toggle(setFlipSort)('moves')} />
            </>
          )}
          cells={(d: FlipDeal) => (
            <>
              <Num className="text-skin-base">
                <span className="inline-flex items-center gap-1">
                  {d.raised && <Warn text={t('deals.raised', { bid: formatPrice(d.item.bestBid, locale) })} />}
                  {formatPrice(d.buyAt, locale)}
                </span>
              </Num>
              <Num className="text-skin-base">
                <span className="inline-flex items-center gap-1">
                  {d.capped && <Warn text={t('deals.capped', { ask: formatPrice(d.item.bestAsk, locale) })} />}
                  {formatPrice(d.sellAt, locale)}
                </span>
              </Num>
              <Num className="text-green-400">{formatSignedPct(d.margin, locale)}%</Num>
              <Num className="text-green-400">{formatSigned(d.perUnit, locale)}</Num>
              <Num className="text-skin-muted">
                <span title={t('deals.activityHint', { ask: d.stats.askMoves, bid: d.stats.bidMoves })}>{d.moves}</span>
              </Num>
            </>
          )}
          cols={5}
        />
      </>
    )
  }

  return (
    <div className="space-y-3">
      {filters}
      {!stats.isLoading && !stats.isError && (
        <p className="text-[11px] text-skin-muted">{t('deals.statsInfo', { days, hubs: hubsWithHistory })}</p>
      )}
      {body}
      <p className="text-[11px] text-skin-dark">
        {t('deals.footnote', { hours: STALE_HOURS, minHours: MIN_STATS_HOURS })} {t(FOOTNOTES[kind])}
      </p>
    </div>
  )
}

function Summary({ children }: { children: ReactNode }) {
  return <p className="text-[11px] text-skin-muted" data-testid="deals-summary">{children}</p>
}

/** Narx odatiy narx bilan almashtirilgani haqida belgi (sababi — title'da). */
function Warn({ text }: { text: string }) {
  return (
    <span title={text} className="inline-flex">
      <AlertTriangle size={10} className="text-amber-400" aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  )
}

function Num({ className, children }: { className: string; children: ReactNode }) {
  return <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${className}`}>{children}</td>
}

function Qty({ qty, item, locale, highlight = false }: {
  qty: number
  item: MarketItemPrice
  locale: string
  highlight?: boolean
}) {
  const { t } = useTranslation()
  if (qty <= 0) return <td className="px-2 py-1.5 text-right text-skin-dark">—</td>
  return (
    <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${highlight ? 'text-dark-gold' : 'text-skin-base'}`}>
      {formatKg(qty, locale)} <span className="text-[10px] text-skin-dark">{item.pieces ? t('market.pcs') : t('market.kg')}</span>
    </td>
  )
}

function DealTable<R extends DealBase>({ rows, hubs, nameOf, head, cells, cols }: {
  rows: R[]
  hubs: HubBook[]
  nameOf: (m: MarketItemPrice) => string
  head: ReactNode
  cells: (row: R) => ReactNode
  cols: number
}) {
  const { t } = useTranslation()
  const hubById = new Map(hubs.map((h) => [h.id, h]))
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-dark-card">
            <tr className="text-skin-muted border-b border-dark-border">
              <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
              <th className="text-left font-normal px-2 py-2">{t('deals.colHub')}</th>
              {head}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const name = nameOf(r.item)
              return (
                <tr key={`${r.hubId}|${r.item.code}`} className="border-b border-dark-border/40 hover:bg-dark-hover" data-testid="deal-row">
                  <td className="px-3 py-1.5">
                    <Link
                      to={marketLink(r.hubId, r.item.code)}
                      title={t('deals.openMarket')}
                      className="flex items-center gap-2 text-skin-base hover:text-dark-gold"
                    >
                      <ItemImageIcon imageUrl={r.item.imageUrl} alt={name} size={20} />
                      <span className="truncate">{name}</span>
                    </Link>
                  </td>
                  <td className="px-2 py-1.5 text-[11px] text-skin-muted whitespace-nowrap">{hubLabel(hubById.get(r.hubId))}</td>
                  {cells(r)}
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={cols + 2} className="px-3 py-8 text-center text-skin-dark">{t('deals.noDeals')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Clock } from 'lucide-react'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import SortHeader from '../ui/SortHeader'
import type { MarketItemPrice } from '../../api/market'
import { hubSummaries, priceMatrix, type MatrixCell, type MatrixRow } from '../../utils/hubCompare'
import { formatKg, formatPrice, formatSignedPct, relativeTime } from '../../utils/market'
import { hubLabel, isStale, sortByKey, STALE_HOURS, type HubBook } from '../../utils/trade'

type SortKey = 'gap' | 'hubs'

const marketLink = (base: string, code: string) =>
  `/market?base=${encodeURIComponent(base)}&item=${encodeURIComponent(code)}`

/**
 * Hablarni solishtirish (hisob: utils/hubCompare.ts): yuqorida har habning umumiy ko'rsatkichlari,
 * pastda item × hab narx matritsasi — qayerda arzon olish va qayerda qimmat sotish mumkin.
 */
export default function HubCompare({ hubs, nameOf, matches, locale }: {
  hubs: HubBook[]
  nameOf: (m: MarketItemPrice) => string
  matches: (m: MarketItemPrice) => boolean
  locale: string
}) {
  const { t } = useTranslation()
  const [multiOnly, setMultiOnly] = useState(true)
  const [freshOnly, setFreshOnly] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'gap', desc: true })

  const shown = useMemo(() => (freshOnly ? hubs.filter((h) => !isStale(h.capturedAt)) : hubs), [hubs, freshOnly])
  const summaries = useMemo(() => hubSummaries(shown), [shown])
  const matrix = useMemo(() => priceMatrix(shown), [shown])
  const visible = useMemo(() => {
    const rows = matrix
      .filter((r) => (!multiOnly || r.hubs >= 2) && matches(r.item))
      .sort((a, b) => nameOf(a.item).localeCompare(nameOf(b.item), locale))
    // Bir xil qiymatlilar nom bo'yicha qoladi (tartiblash barqaror)
    return sortByKey(rows, (r) => (sort.key === 'gap' ? r.gap : r.hubs), sort.desc)
  }, [matrix, multiOnly, matches, nameOf, locale, sort])

  const onSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }))
  const ageOf = (iso: string | null) => (iso ? relativeTime(iso, locale) : '—')
  const pct = (v: number | null) => (v == null ? '—' : `${formatSignedPct(v, locale)}%`)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip active={multiOnly} onClick={() => setMultiOnly((v) => !v)} title={t('hubCompare.multiOnlyHint')}>
          {t('hubCompare.multiOnly')}
        </Chip>
        <Chip
          active={freshOnly}
          onClick={() => setFreshOnly((v) => !v)}
          title={t('hubCompare.freshOnlyHint', { hours: STALE_HOURS })}
        >
          {t('hubCompare.freshOnly')}
        </Chip>
      </div>

      {/* Hablar xulosasi */}
      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-dark-card">
              <tr className="text-skin-muted border-b border-dark-border">
                <th className="text-left font-normal px-3 py-2">{t('hubCompare.colHub')}</th>
                <th className="text-left font-normal px-2 py-2">{t('hubCompare.colAge')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('hubCompare.itemsHint')}>{t('hubCompare.colItems')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('hubCompare.sellersHint')}>{t('hubCompare.colSellers')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('hubCompare.buyersHint')}>{t('hubCompare.colBuyers')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('hubCompare.npcHint')}>{t('hubCompare.colNpc')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('hubCompare.cheapestHint')}>{t('hubCompare.colCheapest')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('hubCompare.dearestHint')}>{t('hubCompare.colDearest')}</th>
                <th className="text-right font-normal px-3 py-2" title={t('hubCompare.spreadHint')}>{t('hubCompare.colSpread')}</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((s) => (
                <tr key={s.id} className="border-b border-dark-border/40" data-testid="hub-summary">
                  <td className="px-3 py-1.5 text-skin-base whitespace-nowrap">{hubLabel(s)}</td>
                  <td className={`px-2 py-1.5 whitespace-nowrap ${s.stale ? 'text-amber-400' : 'text-skin-muted'}`}>
                    <span
                      className="inline-flex items-center gap-1"
                      title={s.capturedAt ? new Date(s.capturedAt).toLocaleString(locale) : undefined}
                    >
                      {s.stale && <Clock size={10} aria-hidden="true" />}
                      {ageOf(s.capturedAt)}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-skin-base">{s.items}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted">{s.sellers}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted">{s.buyers}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted">{s.npcBuyers}</td>
                  <td className={`px-2 py-1.5 text-right tabular-nums ${s.cheapest > 0 ? 'text-green-400' : 'text-skin-dark'}`}>
                    {s.cheapest}
                  </td>
                  <td className={`px-2 py-1.5 text-right tabular-nums ${s.dearest > 0 ? 'text-dark-gold' : 'text-skin-dark'}`}>
                    {s.dearest}
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums text-skin-muted">
                    {s.medianSpread == null ? '—' : `${Math.round(s.medianSpread)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Narx matritsasi */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-skin-muted">
        <span>{t('hubCompare.summary', { count: visible.length, hubs: shown.length })}</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-green-500/25 border border-green-400/50" aria-hidden="true" />
          {t('hubCompare.legendBuy')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm bg-dark-gold/25 border border-dark-gold/50" aria-hidden="true" />
          {t('hubCompare.legendSell')}
        </span>
        <span className="text-skin-dark">{t('hubCompare.legendCell')}</span>
      </div>

      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-dark-card">
              <tr className="text-skin-muted border-b border-dark-border">
                <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
                {/* Hablar soni va farq nom yonida — hablar ko'p bo'lsa ham jadvalni surmasdan ko'rinadi */}
                <SortHeader
                  label={t('hubCompare.colHubs')}
                  hint={t('hubCompare.hubsHint')}
                  active={sort.key === 'hubs'}
                  desc={sort.desc}
                  onClick={() => onSort('hubs')}
                />
                <SortHeader
                  label={t('hubCompare.colGap')}
                  hint={t('hubCompare.gapHint')}
                  active={sort.key === 'gap'}
                  desc={sort.desc}
                  onClick={() => onSort('gap')}
                />
                {shown.map((h, i) => {
                  const stale = isStale(h.capturedAt)
                  return (
                    <th
                      key={h.id}
                      className={`text-right font-normal px-2 py-2 whitespace-nowrap ${i === 0 ? 'border-l border-dark-border' : ''}`}
                    >
                      <span className="block text-skin-base">{hubLabel(h)}</span>
                      <span className={`text-[10px] inline-flex items-center gap-0.5 ${stale ? 'text-amber-400' : 'text-skin-dark'}`}>
                        {stale && <Clock size={9} aria-hidden="true" />}
                        {ageOf(h.capturedAt)}
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.key} className="border-b border-dark-border/40 hover:bg-dark-hover/40" data-testid="compare-row">
                  <td className="px-3 py-1.5">
                    <span className="flex items-center gap-2 text-skin-base">
                      <ItemImageIcon imageUrl={r.item.imageUrl} alt={nameOf(r.item)} size={20} />
                      <span className="truncate">{nameOf(r.item)}</span>
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-skin-muted">{r.hubs}</td>
                  <td
                    className={`px-3 py-1.5 text-right tabular-nums whitespace-nowrap ${
                      r.gap != null && r.gap > 0 ? 'text-green-400' : 'text-skin-dark'
                    }`}
                    title={r.minAsk && r.maxBid
                      ? t('hubCompare.gapRoute', {
                        buy: hubLabel(hubs.find((h) => h.id === r.minAsk!.hubId)),
                        sell: hubLabel(hubs.find((h) => h.id === r.maxBid!.hubId)),
                      })
                      : undefined}
                    data-testid="compare-gap"
                  >
                    {pct(r.gap)}
                  </td>
                  {shown.map((h, i) => (
                    <td key={h.id} className={`px-1 py-1 text-right ${i === 0 ? 'border-l border-dark-border' : ''}`}>
                      <PriceCell row={r} cell={r.cells.get(h.id)} locale={locale} />
                    </td>
                  ))}
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={shown.length + 3} className="px-3 py-8 text-center text-skin-dark">{t('hubCompare.noItems')}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-skin-dark">{t('hubCompare.footnote')}</p>
    </div>
  )
}

function PriceCell({ row, cell, locale }: { row: MatrixRow; cell: MatrixCell | undefined; locale: string }) {
  const { t } = useTranslation()
  if (!cell) return <span className="text-skin-dark px-1.5">—</span>
  // "Eng yaxshi" faqat kamida ikki habda narx bo'lsa ma'noli
  const compared = row.hubs >= 2
  const bestBuy = compared && cell.ask != null && row.minAsk?.price === cell.ask
  const bestSell = compared && cell.bid != null && row.maxBid?.price === cell.bid
  const unit = cell.item.pieces ? t('market.pcs') : t('market.kg')
  return (
    <Link
      to={marketLink(cell.hubId, cell.item.code)}
      title={t('hubCompare.cellHint', {
        ask: formatPrice(cell.ask, locale),
        askVolume: formatKg(cell.askVolume, locale),
        bid: formatPrice(cell.bid, locale),
        bidVolume: formatKg(cell.bidVolume, locale),
        unit,
      })}
      className="flex flex-col items-end rounded px-0.5 py-0.5 tabular-nums whitespace-nowrap hover:bg-dark-hover transition-colors"
    >
      <span
        className={`rounded px-1 ${bestBuy ? 'text-green-400 bg-green-500/15' : 'text-skin-base'}`}
        data-best-buy={bestBuy || undefined}
      >
        {formatPrice(cell.ask, locale)}
      </span>
      <span
        className={`rounded px-1 text-[11px] ${bestSell ? 'text-dark-gold bg-dark-gold/15' : 'text-skin-muted'}`}
        data-best-sell={bestSell || undefined}
      >
        {cell.npcBid && cell.bid != null && <span className="mr-1 text-[9px] text-skin-dark">{t('hubCompare.npc')}</span>}
        {formatPrice(cell.bid, locale)}
      </span>
    </Link>
  )
}

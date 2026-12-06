import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, CandlestickChart, Clock } from 'lucide-react'
import type { CraftItem } from '../../api/types'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useMarketHubs } from '../../hooks/useMarket'
import ChangeCell from '../market/ChangeCell'
import ItemImageIcon from '../ui/ItemImageIcon'
import { amountAtBest, itemMarket, type HubQuote, type ItemMarket } from '../../utils/itemMarket'
import { formatKg, formatPrice, formatSigned, intlLocale, percentChange } from '../../utils/market'
import { hubLabel, isStale, type HubBook } from '../../utils/trade'

/**
 * Sevimlilar sahifasida: har sevimli itemning barcha hablardagi eng yaxshi narxlari — darhol
 * sotish (eng qimmat xaridor) va sotib olish (eng arzon sotuvchi), ularning sutkalik o'zgarishi
 * va hablar orasidagi foydali yo'l. Hech bir habda yo'q itemlar soni pastda yoziladi.
 */
export default function FavoritesPrices({ items }: { items: CraftItem[] }) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { hubs } = useMarketHubs(items.length > 0)

  const rows = useMemo(
    () => items.map((item) => ({ item, market: itemMarket(hubs, item.id) })).filter((r) => r.market.quotes.length > 0),
    [items, hubs],
  )
  const hubById = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs])

  if (rows.length === 0) return null
  const missing = items.length - rows.length

  return (
    <section className="panel overflow-hidden" aria-labelledby="favorites-prices-title">
      <div className="p-4 pb-2">
        <h2 id="favorites-prices-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <CandlestickChart size={16} className="text-dark-gold" />
          {t('watchlist.title')}
        </h2>
        <p className="text-[11px] text-skin-muted mt-1">{t('watchlist.subtitle')}</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-dark-card">
            <tr className="text-skin-muted border-b border-dark-border">
              <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('itemMarket.bestSellHint')}>{t('itemMarket.bestSell')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('itemMarket.bestBuyHint')}>{t('itemMarket.bestBuy')}</th>
              <th className="text-right font-normal px-3 py-2" title={t('itemMarket.routeHint')}>{t('itemMarket.route')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item, market }) => (
              <Row
                key={item.id}
                item={item}
                name={getField(item, 'name') || item.name}
                market={market}
                hubById={hubById}
                locale={locale}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2 text-[11px] text-skin-dark">
        {t('watchlist.footnote')}
        {missing > 0 && <> {t('watchlist.missing', { count: missing })}</>}
      </p>
    </section>
  )
}

function Row({ item, name, market, hubById, locale }: {
  item: CraftItem
  name: string
  market: ItemMarket
  hubById: Map<string, HubBook>
  locale: string
}) {
  const { t } = useTranslation()
  const pieces = market.quotes[0].price.pieces
  const unit = pieces ? t('market.pcs') : t('market.kg')
  const { bestBid, bestAsk, route } = market
  return (
    <tr className="border-b border-dark-border/40 hover:bg-dark-hover align-top">
      <td className="px-3 py-1.5">
        <Link to={`/items/${item.id}`} className="flex items-center gap-2 text-skin-base hover:text-skin-accent">
          <ItemImageIcon imageUrl={item.imageUrl} alt={name} size={20} />
          <span className="truncate">{name}</span>
        </Link>
      </td>
      <td className="px-2 py-1.5 text-right">
        <Quote q={bestBid} side="bid" unit={unit} hubById={hubById} locale={locale} />
      </td>
      <td className="px-2 py-1.5 text-right">
        <Quote q={bestAsk} side="ask" unit={unit} hubById={hubById} locale={locale} />
      </td>
      <td className="px-3 py-1.5 text-right whitespace-nowrap">
        {route ? (
          <Link
            to={`/trade?from=${encodeURIComponent(route.from)}&to=${encodeURIComponent(route.to)}&q=${encodeURIComponent(route.code)}`}
            className="hover:text-dark-gold"
          >
            <span className="block tabular-nums text-green-400">{formatSigned(route.profit, locale)} ₣</span>
            <span className="flex items-center justify-end gap-1 text-[10px] text-skin-dark">
              <span className="truncate max-w-[7rem]">{hubLabel(hubById.get(route.from))}</span>
              <ArrowRight size={10} aria-hidden="true" />
              <span className="truncate max-w-[7rem]">{hubLabel(hubById.get(route.to))}</span>
              <span>· {formatKg(route.qty, locale)} {unit}</span>
            </span>
          </Link>
        ) : (
          <span className="text-skin-dark">—</span>
        )}
      </td>
    </tr>
  )
}

function Quote({ q, side, unit, hubById, locale }: {
  q: HubQuote | null
  side: 'bid' | 'ask'
  unit: string
  hubById: Map<string, HubBook>
  locale: string
}) {
  const { t } = useTranslation()
  if (!q) return <span className="text-skin-dark">—</span>
  const p = q.price
  const price = side === 'bid' ? p.bestBid : p.bestAsk
  const prev = side === 'bid' ? p.prevBid : p.prevAsk
  const amount = amountAtBest(side === 'bid' ? p.bids : p.asks, price)
  const change = percentChange(price, prev)
  return (
    <>
      <span className="flex items-center justify-end gap-2 tabular-nums">
        {change != null && Math.abs(change) >= 0.05 && (
          <span className={`text-[10px] ${change > 0 ? 'text-green-400/80' : 'text-red-400/80'}`} title={t('watchlist.changeHint')}>
            <ChangeCell value={change} locale={locale} />
          </span>
        )}
        <span className="text-skin-base">{formatPrice(price, locale)} ₣</span>
      </span>
      <span className="flex items-center justify-end gap-1 text-[10px] text-skin-dark">
        <span className="truncate max-w-[10rem]">{hubLabel(hubById.get(q.hubId) ?? { id: q.hubId, name: q.hubName })}</span>
        {amount != null && <span className="whitespace-nowrap">· {t('processing.upTo', { amount: formatKg(amount, locale), unit })}</span>}
        {isStale(q.capturedAt) && (
          <span title={t('overview.staleHint')} className="inline-flex shrink-0">
            <Clock size={10} className="text-amber-400" />
          </span>
        )}
      </span>
    </>
  )
}

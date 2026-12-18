import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CandlestickChart, Route } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import ChangeCell from './ChangeCell'
import ItemPriceAlerts from './ItemPriceAlerts'
import { useMarketHubs } from '../../hooks/useMarket'
import { amountAtBest, itemMarket, type HubQuote } from '../../utils/itemMarket'
import {
  formatKg, formatPrice, formatSigned, intlLocale, percentChange, relativeTime,
} from '../../utils/market'
import { hubLabel, isStale } from '../../utils/trade'

const marketLink = (base: string, code: string) =>
  `/market?base=${encodeURIComponent(base)}&item=${encodeURIComponent(code)}`

const hubOf = (q: HubQuote) => ({ id: q.hubId, name: q.hubName })

/**
 * Item sahifasida: shu item o'yindagi qaysi hablarda qanchadan sotilyapti va olinyapti,
 * qayerda darhol sotish qimmatroq, qayerda sotib olish arzonroq, hablar orasida foydali yo'l.
 * Market faqat tizimga kirganlarga ochiq; item hech bir habda bo'lmasa panel chiqmaydi.
 */
export default function ItemMarketPanel({ itemId }: { itemId: number }) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { user } = useAuth()
  const { hubs } = useMarketHubs(!!user)
  const market = useMemo(() => itemMarket(hubs, itemId), [hubs, itemId])

  if (!user || market.quotes.length === 0) return null

  const { quotes, bestBid, bestAsk, route } = market
  const pieces = quotes[0].price.pieces
  const qtyUnit = pieces ? t('market.pcs') : t('market.kg')
  const priceUnit = pieces ? t('market.unitPcs') : t('market.unit')

  return (
    <section className="panel p-5" aria-labelledby="item-market-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-1">
        <h2 id="item-market-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <CandlestickChart size={16} className="text-skin-muted" />
          {t('itemMarket.title')}
        </h2>
        <Link
          to={`/trade?q=${encodeURIComponent(quotes[0].price.code)}`}
          className="text-[11px] text-skin-muted hover:text-dark-gold inline-flex items-center gap-1"
        >
          <Route size={12} aria-hidden="true" />
          {t('trade.title')}
        </Link>
      </div>
      <p className="text-[11px] text-skin-muted mb-3">{t('itemMarket.subtitle')}</p>

      <div className={`grid grid-cols-1 gap-2 mb-4 ${route ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <Tile
          label={t('itemMarket.bestSell')}
          hint={t('itemMarket.bestSellHint')}
          quote={bestBid}
          price={bestBid?.price.bestBid ?? null}
          amount={bestBid ? amountAtBest(bestBid.price.bids, bestBid.price.bestBid) : null}
          priceUnit={priceUnit}
          qtyUnit={qtyUnit}
          locale={locale}
          none={t('itemMarket.noBuyers')}
        />
        <Tile
          label={t('itemMarket.bestBuy')}
          hint={t('itemMarket.bestBuyHint')}
          quote={bestAsk}
          price={bestAsk?.price.bestAsk ?? null}
          amount={bestAsk ? amountAtBest(bestAsk.price.asks, bestAsk.price.bestAsk) : null}
          priceUnit={priceUnit}
          qtyUnit={qtyUnit}
          locale={locale}
          none={t('itemMarket.noSellers')}
        />
        {route && (
          <Link
            to={`/trade?from=${encodeURIComponent(route.from)}&to=${encodeURIComponent(route.to)}&q=${encodeURIComponent(route.code)}`}
            className="rounded-lg border border-dark-border bg-dark-bg/60 px-3 py-2 hover:border-dark-gold/40 transition-colors"
            title={t('itemMarket.routeHint')}
          >
            <div className="text-[10px] text-skin-muted">{t('itemMarket.route')}</div>
            <div className="text-sm tabular-nums text-green-400">
              {formatSigned(route.profit, locale)} <span className="text-[10px] text-skin-dark">₣</span>
            </div>
            <div className="text-[11px] text-skin-muted flex flex-wrap items-center gap-x-1">
              <span>{hubLabel(hubs.find((h) => h.id === route.from))}</span>
              <ArrowRight size={10} aria-hidden="true" />
              <span>{hubLabel(hubs.find((h) => h.id === route.to))}</span>
              <span className="text-skin-dark">· {formatKg(route.qty, locale)} {qtyUnit}</span>
              {isStale(route.oldestAt) && (
                <AlertTriangle size={10} className="text-amber-400" aria-label={t('trade.staleRoute')} />
              )}
            </div>
          </Link>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-skin-dark text-[11px]">
              <th className="text-left font-normal pb-1.5">{t('trade.colHub')}</th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('itemMarket.bidHint')}>
                {t('market.wanted')}, {priceUnit}
              </th>
              <th className="text-right font-normal pb-1.5 pl-2" title={t('itemMarket.volumeHint')}>{t('itemMarket.volume')}</th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('itemMarket.askHint')}>
                {t('market.onSale')}, {priceUnit}
              </th>
              <th className="text-right font-normal pb-1.5 pl-2" title={t('itemMarket.volumeHint')}>{t('itemMarket.volume')}</th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('market.changeHint')}>{t('market.change')}</th>
              <th className="text-right font-normal pb-1.5 pl-3">{t('trade.colUpdated')}</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => {
              const p = q.price
              const stale = isStale(q.capturedAt)
              const change = percentChange(p.bestAsk, p.prevAsk) ?? percentChange(p.bestBid, p.prevBid)
              const topBid = q === bestBid
              const topAsk = q === bestAsk
              return (
                <tr key={q.hubId} className="border-t border-dark-border/30">
                  <td className="py-1.5">
                    <Link to={marketLink(q.hubId, p.code)} className="text-skin-base hover:text-dark-gold">
                      {hubLabel(hubOf(q))}
                    </Link>
                  </td>
                  <td
                    className={`py-1.5 pl-3 text-right tabular-nums ${topBid ? 'text-green-400 font-medium' : 'text-skin-base'}`}
                    title={topBid ? t('itemMarket.bestSellHint') : undefined}
                  >
                    {formatPrice(p.bestBid, locale)}
                  </td>
                  <td className="py-1.5 pl-2 text-right tabular-nums text-skin-muted whitespace-nowrap">
                    {p.bestBid != null ? `${formatKg(p.bidVolumeKg, locale)} ${qtyUnit}` : ''}
                  </td>
                  <td
                    className={`py-1.5 pl-3 text-right tabular-nums ${topAsk ? 'text-green-400 font-medium' : 'text-skin-base'}`}
                    title={topAsk ? t('itemMarket.bestBuyHint') : undefined}
                  >
                    {formatPrice(p.bestAsk, locale)}
                  </td>
                  <td className="py-1.5 pl-2 text-right tabular-nums text-skin-muted whitespace-nowrap">
                    {p.bestAsk != null ? `${formatKg(p.askVolumeKg, locale)} ${qtyUnit}` : ''}
                  </td>
                  <td className="py-1.5 pl-3 text-right tabular-nums text-skin-muted whitespace-nowrap">
                    <ChangeCell value={change} locale={locale} />
                  </td>
                  <td
                    className={`py-1.5 pl-3 text-right whitespace-nowrap ${stale ? 'text-amber-400' : 'text-skin-dark'}`}
                    title={q.capturedAt ? new Date(q.capturedAt).toLocaleString(locale) : undefined}
                  >
                    {stale && <AlertTriangle size={10} className="inline mr-1 -mt-0.5" aria-hidden="true" />}
                    {q.capturedAt ? relativeTime(q.capturedAt, locale) : '—'}
                    {stale && <span className="sr-only"> ({t('trade.staleShort')})</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {quotes.some((q) => isStale(q.capturedAt)) && (
        <p className="text-[11px] text-amber-400/90 mt-2">{t('trade.staleRoute')}</p>
      )}
      <ItemPriceAlerts code={quotes[0].price.code} quotes={quotes} hubs={hubs} priceUnit={priceUnit} locale={locale} />
    </section>
  )
}

function Tile({ label, hint, quote, price, amount, priceUnit, qtyUnit, locale, none }: {
  label: string
  hint: string
  quote: HubQuote | null
  price: number | null
  amount: number | null
  priceUnit: string
  qtyUnit: string
  locale: string
  none: string
}) {
  const { t } = useTranslation()
  if (!quote || price == null) {
    return (
      <div className="rounded-lg border border-dark-border bg-dark-bg/60 px-3 py-2" title={hint}>
        <div className="text-[10px] text-skin-muted">{label}</div>
        <div className="text-xs text-skin-dark mt-1">{none}</div>
      </div>
    )
  }
  const stale = isStale(quote.capturedAt)
  return (
    <Link
      to={marketLink(quote.hubId, quote.price.code)}
      className="rounded-lg border border-dark-border bg-dark-bg/60 px-3 py-2 hover:border-dark-gold/40 transition-colors"
      title={hint}
    >
      <div className="text-[10px] text-skin-muted">{label}</div>
      <div className="text-sm tabular-nums text-skin-base">
        {formatPrice(price, locale)} <span className="text-[10px] text-skin-dark">{priceUnit}</span>
      </div>
      <div className="text-[11px] text-skin-muted flex flex-wrap items-center gap-x-1">
        <span>{hubLabel(hubOf(quote))}</span>
        {amount != null && (
          <span className="text-skin-dark">
            · {t('itemMarket.atPrice', { amount: formatKg(amount, locale), unit: qtyUnit })}
          </span>
        )}
        {stale && <AlertTriangle size={10} className="text-amber-400" aria-label={t('trade.staleRoute')} />}
      </div>
    </Link>
  )
}

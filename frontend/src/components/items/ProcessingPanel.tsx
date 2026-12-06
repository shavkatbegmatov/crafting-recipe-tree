import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Clock, Factory } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useItems } from '../../hooks/useItems'
import { useMarketHubs } from '../../hooks/useMarket'
import { useRecipeBook } from '../../hooks/useRecipeBook'
import ItemImageIcon from '../ui/ItemImageIcon'
import { formatTime } from '../../utils/formatTime'
import { itemMarket, amountAtBest } from '../../utils/itemMarket'
import { formatKg, formatPrice, formatSignedPct, intlLocale } from '../../utils/market'
import { processingByMaterial, type ProcessingOption } from '../../utils/processing'
import { hubLabel, isStale } from '../../utils/trade'

/** Boshida ko'rsatiladigan qatorlar soni; qolgani "hammasi" tugmasi bilan. */
const TOP = 8

/**
 * Item sahifasida: shu xomashyoni o'zini sotgandan ko'ra undan nima yasab sotish foydaliroq.
 * Har mahsulot uchun — xomashyoning 1 birligi shu yo'lda nechaga aylanadi va xom sotishdan
 * qanchaga farq qiladi. Market faqat tizimga kirganlarga ochiq; xomashyo hech bir retseptda
 * ishlatilmasa yoki mahsulotlar narxi topilmasa panel chiqmaydi.
 */
export default function ProcessingPanel({ itemId }: { itemId: number }) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { user } = useAuth()
  const items = useItems()
  const recipes = useRecipeBook(!!user)
  const { hubs } = useMarketHubs(!!user)
  const [showAll, setShowAll] = useState(false)

  const options = useMemo(
    () => processingByMaterial(items.data ?? [], recipes.data ?? [], hubs, [itemId]).get(itemId) ?? [],
    [items.data, recipes.data, hubs, itemId],
  )
  const raw = useMemo(() => itemMarket(hubs, itemId), [hubs, itemId])

  if (!user || options.length === 0) return null

  const itemById = new Map((items.data ?? []).map((it) => [it.id, it]))
  const hubById = new Map(hubs.map((h) => [h.id, h]))
  const self = itemById.get(itemId)
  const selfName = self ? getField(self, 'name') || self.name : ''
  const pieces = raw.quotes[0]?.price.pieces ?? false
  const unit = pieces ? t('market.pcs') : t('market.kg')
  const rawBid = raw.bestBid?.price.bestBid ?? null
  const shown = showAll ? options : options.slice(0, TOP)

  return (
    <section className="panel p-5" aria-labelledby="processing-title">
      <h2 id="processing-title" className="text-sm font-semibold text-skin-base flex items-center gap-2 mb-1">
        <Factory size={16} className="text-skin-muted" />
        {t('processing.title')}
      </h2>
      <p className="text-[11px] text-skin-muted mb-3">{t('processing.subtitle', { name: selfName, unit })}</p>

      <div className="text-xs mb-3 flex flex-wrap items-baseline gap-x-2" data-testid="processing-raw">
        <span className="text-skin-muted">{t('processing.sellRaw')}:</span>
        {raw.bestBid && rawBid != null ? (
          <>
            <span className="tabular-nums text-skin-base font-medium">
              {formatPrice(rawBid, locale)} ₣/{unit}
            </span>
            <span className="text-[11px] text-skin-dark">
              {hubLabel(hubById.get(raw.bestBid.hubId))}
              {(() => {
                const a = amountAtBest(raw.bestBid.price.bids, rawBid)
                return a != null ? ` · ${t('processing.upTo', { amount: formatKg(a, locale), unit })}` : ''
              })()}
            </span>
          </>
        ) : (
          <span className="text-skin-dark">{t('itemMarket.noBuyers')}</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-skin-dark text-[11px]">
              <th className="text-left font-normal pb-1.5">{t('processing.colProduct')}</th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('processing.valueHint', { unit })}>
                {t('processing.colValue', { unit })}
              </th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('processing.sellHint')}>
                {t('processing.colSell')}
              </th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('processing.othersHint')}>
                {t('processing.colOthers')}
              </th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('processing.timeHint', { unit })}>
                {t('processing.colTime', { unit })}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((o) => (
              <Row
                key={o.productId}
                o={o}
                rawBid={rawBid}
                unit={unit}
                locale={locale}
                name={(() => {
                  const p = itemById.get(o.productId)
                  return p ? getField(p, 'name') || p.name : `#${o.productId}`
                })()}
                imageUrl={itemById.get(o.productId)?.imageUrl}
                hub={hubLabel(hubById.get(o.hubId))}
              />
            ))}
          </tbody>
        </table>
      </div>
      {options.length > TOP && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-2 text-[11px] text-skin-muted hover:text-dark-gold"
        >
          {showAll ? t('processing.showLess') : t('processing.showAll', { count: options.length })}
        </button>
      )}
      <p className="text-[11px] text-skin-dark mt-2">{t('processing.footnote')}</p>
    </section>
  )
}

function Row({ o, rawBid, unit, locale, name, imageUrl, hub }: {
  o: ProcessingOption
  rawBid: number | null
  unit: string
  locale: string
  name: string
  imageUrl: string | null | undefined
  hub: string
}) {
  const { t } = useTranslation()
  const productUnit = o.pieces ? t('market.pcs') : t('market.kg')
  const diff = rawBid != null && rawBid > 0 ? ((o.value - rawBid) / rawBid) * 100 : null
  const better = rawBid == null ? o.value > 0 : o.value > rawBid
  return (
    <tr className="border-t border-dark-border/30 align-top">
      <td className="py-1.5">
        <span className="flex items-center gap-2">
          <ItemImageIcon imageUrl={imageUrl} alt={name} size={20} />
          <span className="min-w-0">
            <Link to={`/items/${o.productId}`} className="block truncate text-skin-base hover:text-dark-gold">
              {name}
            </Link>
            <span className="block text-[10px] text-skin-dark">
              {t('processing.perProduct', { qty: formatKg(o.quantity, locale), unit, productUnit })}
            </span>
          </span>
        </span>
      </td>
      <td className="py-1.5 pl-3 text-right whitespace-nowrap">
        <span className={`block tabular-nums font-medium ${o.value <= 0 ? 'text-red-400' : better ? 'text-green-400' : 'text-skin-base'}`}>
          {formatPrice(o.value, locale)} ₣
        </span>
        {diff != null && (
          <span className={`block text-[10px] ${diff > 0 ? 'text-green-400/80' : 'text-skin-dark'}`} title={t('processing.diffHint')}>
            {t('processing.diff', { pct: formatSignedPct(diff, locale) })}
          </span>
        )}
      </td>
      <td className="py-1.5 pl-3 text-right whitespace-nowrap">
        <span className="block tabular-nums text-skin-base">
          {formatPrice(o.sell, locale)} ₣/{productUnit}
        </span>
        <span className="flex items-center justify-end gap-1 text-[10px] text-skin-dark">
          <span className="truncate max-w-[9rem]">{hub}</span>
          {o.sellAmount != null && (
            <span className="whitespace-nowrap">· {t('processing.upTo', { amount: formatKg(o.sellAmount, locale), unit: productUnit })}</span>
          )}
          {isStale(o.capturedAt) && (
            <span title={t('overview.staleHint')} className="inline-flex">
              <Clock size={10} className="text-amber-400" />
            </span>
          )}
        </span>
      </td>
      <td className="py-1.5 pl-3 text-right tabular-nums whitespace-nowrap text-skin-muted">
        {o.othersCost > 0 ? `${formatPrice(o.othersCost, locale)} ₣` : '—'}
      </td>
      <td className="py-1.5 pl-3 text-right whitespace-nowrap text-skin-muted">
        {o.seconds > 0 ? formatTime(Math.max(1, Math.round(o.seconds))) : '—'}
      </td>
    </tr>
  )
}

import { useTranslation } from 'react-i18next'
import { Clock, Coins } from 'lucide-react'
import type { ShoppingCost } from '../../utils/shoppingCost'
import { formatPrice } from '../../utils/market'
import { hubLabel, isStale, type HubBook } from '../../utils/trade'

interface Props {
  /** Kartadagi yetmaydigan xomashyoning bozordagi narxi */
  cost: ShoppingCost
  /** Item nomlari (yetmaydiganlar ro'yxati uchun) */
  nameOf: (itemId: number) => string
  hubById: Map<string, HubBook>
  locale: string
}

/**
 * "Почти хватает" kartasi ostida: yetmaydigan xomashyoni bozordan sotib olish qancha turadi —
 * har biri o'zining eng arzon habidan (hisob: utils/shoppingCost.ts).
 */
export default function BuyMissingLine({ cost, nameOf, hubById, locale }: Props) {
  const { t } = useTranslation()
  const { mixed } = cost

  if (mixed.hubIds.length === 0) {
    return (
      <p className="mt-2.5 pt-2 border-t border-dark-border/60 flex items-center gap-1.5 text-[11px] text-skin-dark">
        <Coins size={11} className="shrink-0" /> {t('inventory.buyMissing.noSellers')}
      </p>
    )
  }

  const stale = mixed.hubIds.map((id) => hubById.get(id)).filter((h): h is HubBook => !!h && isStale(h.capturedAt))

  return (
    <div className="mt-2.5 pt-2 border-t border-dark-border/60 space-y-1 text-[11px]">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex flex-wrap items-center gap-x-1.5 text-skin-muted" title={t('inventory.buyMissing.hint')}>
          <Coins size={11} className="shrink-0 text-dark-gold/80" />
          {t('inventory.buyMissing.title')}
          <span className="text-skin-dark">({mixed.hubIds.map((id) => hubLabel(hubById.get(id))).join(', ')})</span>
          {stale.length > 0 && (
            <span
              role="img"
              aria-label={t('plan.marketStale', { hubs: stale.map(hubLabel).join(', ') })}
              title={t('plan.marketStale', { hubs: stale.map(hubLabel).join(', ') })}
              className="text-amber-400"
            >
              <Clock size={11} aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="font-mono text-dark-gold whitespace-nowrap">≈ {formatPrice(mixed.cost, locale)} ₣</span>
      </div>
      {mixed.short.length > 0 && (
        <p className="text-amber-400">{t('plan.marketShort', { items: mixed.short.map(nameOf).join(', ') })}</p>
      )}
    </div>
  )
}

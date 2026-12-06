import { useTranslation } from 'react-i18next'
import { AlertTriangle, Clock, Coins } from 'lucide-react'
import type { CraftOrSell } from '../../utils/craftOrSell'
import { formatKg, formatPrice, formatSigned } from '../../utils/market'
import { hubLabel, isStale, type HubBook } from '../../utils/trade'

interface Props {
  /** null — mahsulotga hech bir habda xaridor yo'q */
  value: CraftOrSell | null
  hubById: Map<string, HubBook>
  locale: string
}

/**
 * Inventar kartasi ostida: yasab sotish xomashyoni o'zini sotishdan qancha ko'p (yoki kam)
 * beradi. Hisob: utils/craftOrSell.ts.
 */
export default function CraftOrSellLine({ value, hubById, locale }: Props) {
  const { t } = useTranslation()

  if (value === null) {
    return (
      <p className="mt-2.5 pt-2 border-t border-dark-border/60 flex items-center gap-1.5 text-[11px] text-skin-dark">
        <Coins size={11} className="shrink-0" /> {t('inventory.craftValue.noBuyers')}
      </p>
    )
  }

  const { sale, raw, gain, max } = value
  const unit = value.pieces ? t('inventory.gameStorage.pcs') : t('inventory.gameStorage.kg')
  const partial = sale.qty < max - 1e-9 * Math.max(1, max)
  const stale = [...new Set([value.hubId, ...raw.hubIds])]
    .map((id) => hubById.get(id))
    .filter((h): h is HubBook => !!h && isStale(h.capturedAt))
  const better = gain > 0

  return (
    <div className="mt-2.5 pt-2 border-t border-dark-border/60 space-y-1 text-[11px]">
      <div className="flex items-center gap-1.5 text-skin-muted" title={t('inventory.craftValue.hint')}>
        <Coins size={11} className="shrink-0 text-dark-gold/80" />
        {t('inventory.craftValue.title')}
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
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-skin-muted">
          {t('inventory.craftValue.product', {
            qty: formatKg(sale.qty, locale),
            unit,
            hub: hubLabel(hubById.get(value.hubId)),
          })}
        </span>
        <span className="font-mono text-skin-base whitespace-nowrap">{formatPrice(sale.revenue, locale)} ₣</span>
      </div>
      {partial && (
        <p className="text-skin-dark">
          {t('inventory.craftValue.partial', { sold: formatKg(sale.qty, locale), total: formatKg(max, locale), unit })}
        </p>
      )}
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-1 text-skin-muted">
          {t('inventory.craftValue.raw')}
          {!raw.complete && (
            <span
              role="img"
              aria-label={t('inventory.craftValue.rawPartial')}
              title={t('inventory.craftValue.rawPartial')}
              className="text-amber-400"
            >
              <AlertTriangle size={11} aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="font-mono text-skin-muted whitespace-nowrap">{formatPrice(raw.revenue, locale)} ₣</span>
      </div>
      <div className={`flex items-baseline justify-between gap-3 font-medium ${better ? 'text-green-400' : 'text-red-400'}`}>
        <span>{better ? t('inventory.craftValue.craftBetter') : t('inventory.craftValue.rawBetter')}</span>
        <span className="font-mono whitespace-nowrap">{formatSigned(gain, locale)} ₣</span>
      </div>
    </div>
  )
}

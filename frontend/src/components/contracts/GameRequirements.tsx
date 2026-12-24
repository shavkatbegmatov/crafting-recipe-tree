import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Check, Warehouse } from 'lucide-react'
import type { GameRequirement } from '../../api/gameContracts'
import { useItemLabels } from '../../hooks/useItemLabels'
import type { ContractEconomics } from '../../utils/contractEconomics'
import { DEFAULT_CATEGORY_COLOR } from '../../utils/constants'
import { formatQty } from '../../utils/decimal'
import { formatPrice, intlLocale } from '../../utils/market'
import ItemImageIcon from '../ui/ItemImageIcon'

interface Props {
  requirements: GameRequirement[]
  economics: ContractEconomics
  hasStockData: boolean
  hubLabelOf: (hubId: string) => string
  /** Topshirilgani ham ko'rsatilsin (olingan kontrakt). */
  delivery?: boolean
}

/** O'yindagi kontrakt talablari: miqdor (topshirilgani / kerak), ombordagisi va bozordagi narxi. */
export default function GameRequirements({ requirements, economics, hasStockData, hubLabelOf, delivery }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { itemLabel } = useItemLabels()

  return (
    <ul className="space-y-1.5">
      {requirements.map((r) => {
        const { name, imageUrl } = itemLabel(r.code)
        const ev = r.itemId != null ? economics.requirements.get(r.itemId) : undefined
        const done = r.delivered >= r.required
        const unit = t(r.pieces ? 'inventory.gameStorage.pcs' : 'inventory.gameStorage.kg')
        const sources = ev?.sources.map((s) => `${s.baseName}: ${formatQty(s.qty)}`).join(' · ') || undefined
        return (
          <li key={r.code} className="px-2 py-1.5 rounded-md bg-dark-bg/40">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <div className="flex items-center gap-2 grow basis-24 min-w-0">
                <ItemImageIcon imageUrl={imageUrl} alt={name} size={22} fallbackColor={DEFAULT_CATEGORY_COLOR} />
                {r.itemId != null ? (
                  <Link
                    to={`/items/${r.itemId}`}
                    className="text-sm text-skin-base hover:text-skin-accent truncate transition-colors"
                  >
                    {name}
                  </Link>
                ) : (
                  <span className="text-sm text-skin-muted truncate">{name}</span>
                )}
              </div>
              <span className="ml-auto flex items-center gap-1.5 text-sm font-mono whitespace-nowrap">
                {delivery && (
                  <span className={done ? 'text-green-400' : 'text-skin-base'}>
                    {formatQty(r.delivered)} <span className="text-skin-muted">/</span>
                  </span>
                )}
                <span className={delivery ? 'text-skin-muted' : 'text-dark-gold'}>
                  {formatQty(r.required)} {unit}
                </span>
                {delivery && done && <Check size={14} className="text-green-400" aria-label={t('contracts.done')} />}
              </span>
            </div>
            {!done && ev && (ev.remainingCost != null || (hasStockData && ev.inStock > 0)) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1 pl-[30px] text-[11px]">
                {hasStockData && ev.inStock > 0 && (
                  <span
                    title={sources}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${
                      ev.shortfall === 0
                        ? 'bg-green-500/10 text-green-400 border-green-500/30'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    <Warehouse size={10} />
                    {ev.shortfall === 0
                      ? t('contracts.stockFull', { have: formatQty(ev.inStock) })
                      : t('contracts.stockPartial', { have: formatQty(ev.covered), need: formatQty(ev.shortfall) })}
                  </span>
                )}
                {ev.remainingCost != null && (
                  <span
                    className="font-mono text-skin-muted"
                    title={ev.remainingHubId ? hubLabelOf(ev.remainingHubId) : undefined}
                  >
                    {ev.remainingComplete ? '≈ ' : '≥ '}
                    {formatPrice(ev.remainingCost, locale)} ₣
                  </span>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

import { useTranslation } from 'react-i18next'
import { Warehouse } from 'lucide-react'
import type { GameRequirement } from '../../api/gameContracts'
import { useItemLabels } from '../../hooks/useItemLabels'
import type { ContractEconomics } from '../../utils/contractEconomics'
import { formatQty } from '../../utils/decimal'
import { pickupPlan } from '../../utils/gameContracts'

interface Props {
  requirements: GameRequirement[]
  economics: ContractEconomics
}

/** Ko'p bazada bo'lsa ham qator cho'zilib ketmasin; qolganlari kursor ostida. */
const MAX_BASES = 3

/** Materiallarni qayerdan olish: hammasi bor bazalar, bo'lmasa — qaysi bazada nima. */
export default function GamePickup({ requirements, economics }: Props) {
  const { t } = useTranslation()
  const { itemLabel } = useItemLabels()
  const plan = pickupPlan(requirements, economics)
  const ready = economics.readyFromStock

  if (plan && plan.bases.length > 0) {
    const more = plan.bases.length - MAX_BASES
    return (
      <p className="flex items-start gap-1.5 text-xs text-green-400" title={more > 0 ? plan.bases.join(' · ') : undefined}>
        <Warehouse size={12} className="shrink-0 mt-0.5" />
        <span className="min-w-0 break-words">
          {t('contracts.game.pickupAll')}: {plan.bases.slice(0, MAX_BASES).join(' · ')}
          {more > 0 && ` · +${more}`}
        </span>
      </p>
    )
  }
  if (!plan && !ready) return null
  return (
    <div className="text-xs space-y-1">
      {ready && <p className="text-green-400">{t('contracts.readyFromStock')}</p>}
      {plan && (
        <div className="flex items-start gap-1.5 text-skin-muted">
          <Warehouse size={12} className="shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p>{t('contracts.game.pickupWhere')}:</p>
            <ul className="space-y-0.5">
              {plan.stops.map((s) => (
                <li key={s.baseName} className="break-words">
                  <span className="text-skin-base">{s.baseName}</span>
                  {' — '}
                  {s.items
                    .map((it) => `${itemLabel(it.code).name} ${formatQty(it.qty)} ${t(it.pieces ? 'inventory.gameStorage.pcs' : 'inventory.gameStorage.kg')}`)
                    .join(', ')}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}

import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Calculator, CheckSquare, Coins, Gift, Square, Warehouse } from 'lucide-react'
import type { GameActiveContract, GameContractCheck } from '../../api/gameContracts'
import { useLocalizedField } from '../../hooks/useLanguage'
import { toCalculatorItems } from '../../utils/contracts'
import { toMissingCalculatorItems, type ContractEconomics, type StockEntry } from '../../utils/contractEconomics'
import { activeBonus, calculatorLink, knownRequirements } from '../../utils/gameContracts'
import { formatPrice, intlLocale } from '../../utils/market'
import CompanyTag from './CompanyTag'
import DeadlineBadge from './DeadlineBadge'
import GameMoney from './GameMoney'
import GamePickup from './GamePickup'
import GameRequirements from './GameRequirements'
import ZoneLink from './ZoneLink'

interface Props {
  contract: GameActiveContract
  economics: ContractEconomics
  stock: Map<number, StockEntry>
  hasStockData: boolean
  hubLabelOf: (hubId: string) => string
  now: number
}

const CHECKS = new Set([
  'EarnFed', 'UnlockTech', 'CraftOrBuy', 'InstallEquip', 'UnlockTechNode', 'InHotbar', 'OwnProgram',
  'VisitedSatellites', 'BuildCells',
])
const REFUNDS = new Set(['Base', 'Box', 'Burn'])
const linkCls = 'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors'
const goldCls = 'bg-dark-gold/15 text-dark-gold border-dark-gold/30 hover:bg-dark-gold/25'
const quietCls = 'border-dark-border text-skin-muted hover:text-skin-base hover:border-dark-border-hover'

/** O'yinda hozir olingan kontrakt: topshirish holati, muddat, mukofot, ombor qoplami va zona. */
export default function GameContractCard({ contract: c, economics, stock, hasStockData, hubLabelOf, now }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const title = getField(c.stage.templateName, 'name')
  const project = getField(c.stage.projectName, 'name')
  const hint = getField(c.stage.hint, 'name')
  const bonus = activeBonus(c)
  const known = { requirements: knownRequirements(c.requirements) }
  const left = toCalculatorItems(known)
  const missing = toMissingCalculatorItems(known, stock)
  const label = `${c.stage.company} — ${title}`

  const checkText = (k: GameContractCheck) =>
    t(`contracts.game.check.${CHECKS.has(k.kind) ? k.kind : 'other'}`, {
      fed: formatPrice(k.fed, locale), done: k.progress, total: k.count,
    })

  return (
    <article className="panel p-4 space-y-3 border-dark-gold/30" aria-label={label}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <CompanyTag name={c.stage.company} />
            <h3 className="text-sm font-semibold text-skin-base break-words">{title}</h3>
          </div>
          <p className="text-xs text-skin-muted">{project}</p>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1">
          {c.reward > 0 && (
            <span className="flex flex-wrap items-center gap-1 text-sm font-mono text-dark-gold" title={t('contracts.game.perDelivery')}>
              <Coins size={14} /> {formatPrice(c.reward * bonus, locale)} ₣
              {bonus > 1 && (
                <span className="text-[11px] text-green-400" title={t('contracts.game.bonusHint', { coef: bonus })}>
                  ×{bonus}
                </span>
              )}
            </span>
          )}
          <DeadlineBadge deadline={c.expiresAt} now={now} />
        </div>
      </div>

      {hint && <p className="text-xs text-skin-muted">{hint}</p>}

      {c.claimable && (
        <p className="flex items-center gap-1.5 text-xs text-green-400 font-medium">
          <Gift size={14} /> {t('contracts.game.claimable')}
        </p>
      )}

      <div className="flex items-center gap-2">
        <div
          className="flex-1 h-1.5 rounded-full bg-dark-bg overflow-hidden"
          role="progressbar"
          aria-valuenow={c.progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('contracts.progress')}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${c.claimable ? 'bg-green-500' : 'bg-dark-gold'}`}
            style={{ width: `${c.progressPct}%` }}
          />
        </div>
        <span className="text-[11px] font-mono text-skin-muted w-9 text-right">{c.progressPct}%</span>
      </div>

      {c.requirements.length > 0 && (
        <GameRequirements
          requirements={c.requirements}
          economics={economics}
          hasStockData={hasStockData}
          hubLabelOf={hubLabelOf}
          delivery
        />
      )}

      {c.checklist.length > 0 && (
        <ul className="space-y-1">
          {c.checklist.map((k, i) => (
            <li key={i} className={`flex items-start gap-2 text-sm ${k.done ? 'text-green-400' : 'text-skin-base'}`}>
              {k.done ? <CheckSquare size={15} className="mt-0.5 shrink-0" /> : <Square size={15} className="mt-0.5 shrink-0 text-skin-muted" />}
              <span>{checkText(k)}</span>
            </li>
          ))}
        </ul>
      )}
      {c.requirements.length === 0 && c.checklist.length === 0 && c.objectiveTarget > 0 && (
        <p className="text-sm text-skin-base font-mono">{c.objectiveProgress} / {c.objectiveTarget}</p>
      )}

      {hasStockData && c.requirements.length > 0 && <GamePickup requirements={c.requirements} economics={economics} />}
      {c.requirements.length > 0 && <GameMoney economics={economics} hasStockData={hasStockData} />}

      <ul className="text-xs text-skin-muted space-y-1">
        {c.deliveredCount > 0 && (
          <li>
            {t('contracts.game.received')}:{' '}
            <b className="font-mono text-green-400">{formatPrice(c.deliveredFed, locale)} ₣</b>{' '}
            ({t('contracts.game.deliveries', { n: c.deliveredCount })})
          </li>
        )}
        {c.cap > 0 && (
          <li>
            {t('contracts.game.stageProgress')}: <b className="font-mono text-skin-base">{c.progress} / {c.cap}</b>
            {c.progressDelta > 0 && <> ({t('contracts.game.stageDelta', { n: c.progressDelta })})</>}
          </li>
        )}
        {c.requirements.length > 0 && (
          <li>{t(c.fromBaseStorage ? 'contracts.game.fromBase' : 'contracts.game.fromCargo')}</li>
        )}
        {c.cancelRefund && REFUNDS.has(c.cancelRefund) && c.requirements.some((r) => r.delivered > 0) && (
          <li>{t(`contracts.game.refund.${c.cancelRefund}`)}</li>
        )}
      </ul>

      {(left.length > 0 || c.zone) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {left.length > 0 && (
            <Link to={calculatorLink(left, label)} className={`${linkCls} ${goldCls}`}>
              <Calculator size={13} /> {t('contracts.calculate')}
            </Link>
          )}
          {hasStockData && economics.hasAnyCovered && missing.length > 0 && (
            <Link to={calculatorLink(missing, label)} className={`${linkCls} ${quietCls}`}>
              <Warehouse size={13} /> {t('contracts.calculateMissing')}
            </Link>
          )}
          {c.zone && <ZoneLink zone={c.zone} className={`${linkCls} ${quietCls}`} />}
        </div>
      )}
    </article>
  )
}

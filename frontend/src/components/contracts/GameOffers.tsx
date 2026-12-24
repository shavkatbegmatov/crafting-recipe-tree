import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Calculator, Clock, Coins, Trophy, Warehouse } from 'lucide-react'
import { useLocalizedField } from '../../hooks/useLanguage'
import { toCalculatorItems } from '../../utils/contracts'
import { bestOffer, calculatorLink, knownRequirements, type OfferRow } from '../../utils/gameContracts'
import { formatPrice, intlLocale } from '../../utils/market'
import { useDurationText } from './useDurationText'
import CompanyTag from './CompanyTag'
import GameMoney from './GameMoney'
import GamePickup from './GamePickup'
import GameRequirements from './GameRequirements'
import ZoneLink from './ZoneLink'

interface Props {
  rows: OfferRow[]
  hasStockData: boolean
  hubLabelOf: (hubId: string) => string
}

/** Kompaniyalar takliflari yonma-yon: mukofot, talablar, xarajat, sof foyda; eng foydalisi belgilanadi. */
export default function GameOffers({ rows, hasStockData, hubLabelOf }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const durationText = useDurationText()
  const best = bestOffer(rows)

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
      {rows.map(({ offer: o, bonus, economics, fromStock }, i) => {
        const title = getField(o.stage.templateName, 'name')
        const hint = getField(o.stage.hint, 'name')
        const items = toCalculatorItems({ requirements: knownRequirements(o.requirements) })
        return (
          <article
            key={`${o.stage.company}-${o.stage.template}-${i}`}
            className={`panel p-3.5 flex flex-col gap-2.5 min-w-0 ${i === best ? 'border-green-500/40' : ''}`}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <CompanyTag name={o.stage.company} />
                {i === best && (
                  <span className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border bg-green-500/10 text-green-400 border-green-500/30">
                    <Trophy size={10} /> {t('contracts.game.best')}
                  </span>
                )}
              </div>
              <h3 className="text-sm font-semibold text-skin-base break-words">{title}</h3>
              <p className="text-xs text-skin-muted">
                {getField(o.stage.projectName, 'name')}
                {o.cap > 0 && <span className="font-mono"> · {o.progress} / {o.cap}</span>}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {o.reward > 0 && (
                <span className="flex items-center gap-1 text-sm font-mono text-dark-gold" title={t('contracts.game.perDelivery')}>
                  <Coins size={14} /> {formatPrice(o.reward * bonus, locale)} ₣
                  {bonus > 1 && (
                    <span className="text-[11px] text-green-400" title={t('contracts.game.bonusHint', { coef: bonus })}>
                      ×{bonus}
                    </span>
                  )}
                </span>
              )}
              {o.durationSeconds != null && (
                <span className="flex items-center gap-1 text-skin-muted" title={t('contracts.game.duration')}>
                  <Clock size={12} /> {durationText(o.durationSeconds * 1000)}
                </span>
              )}
            </div>

            {hint && <p className="text-xs text-skin-muted">{hint}</p>}

            {o.requirements.length > 0 && (
              <GameRequirements
                requirements={o.requirements}
                economics={economics}
                hasStockData={hasStockData}
                hubLabelOf={hubLabelOf}
              />
            )}
            {hasStockData && <GamePickup requirements={o.requirements} economics={economics} />}
            <GameMoney economics={economics} hasStockData={hasStockData} />
            {hasStockData && fromStock != null && fromStock > 0 && (
              <p className="flex items-center gap-1 text-xs text-green-400">
                <Warehouse size={12} className="shrink-0" /> {t('contracts.game.stockDeliveries', { n: fromStock })}
              </p>
            )}

            {(items.length > 0 || o.zone) && (
              <div className="flex flex-wrap gap-x-3 gap-y-1 mt-auto pt-1 text-xs">
                {items.length > 0 && (
                  <Link
                    to={calculatorLink(items, `${o.stage.company} — ${title}`)}
                    className="flex items-center gap-1 text-dark-gold hover:underline"
                  >
                    <Calculator size={12} /> {t('contracts.game.calculate')}
                  </Link>
                )}
                {o.zone && (
                  <ZoneLink zone={o.zone} className="flex items-center gap-1 text-skin-muted hover:text-skin-base transition-colors" />
                )}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}

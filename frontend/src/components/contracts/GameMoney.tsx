import { useTranslation } from 'react-i18next'
import type { ContractEconomics } from '../../utils/contractEconomics'
import { formatPrice, formatSigned, intlLocale } from '../../utils/market'

interface Props {
  economics: ContractEconomics
  hasStockData: boolean
}

/** Bozordagi narxi, ombordan tashqari qismi va sof foyda. Narx topilmasa — hech narsa. */
export default function GameMoney({ economics: e, hasStockData }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  if (e.totalCost == null) return null
  const row = 'flex flex-wrap items-baseline justify-between gap-x-2'
  return (
    <div className="text-xs space-y-1">
      {hasStockData && e.readyFromStock && <p className="text-green-400">{t('contracts.readyFromStock')}</p>}
      <dl className="space-y-1">
        <div className={row}>
          <dt className="text-skin-muted">{t('contracts.marketCost')}</dt>
          <dd className="font-mono text-skin-base">
            {e.totalComplete ? '' : '≥ '}
            {formatPrice(e.totalCost, locale)} ₣
          </dd>
        </div>
        {hasStockData && e.hasAnyCovered && e.missingCost != null && e.missingCost > 0 && (
          <div className={row}>
            <dt className="text-skin-muted">{t('contracts.missingCost')}</dt>
            <dd className="font-mono text-skin-base">
              {e.missingComplete ? '' : '≥ '}
              {formatPrice(e.missingCost, locale)} ₣
            </dd>
          </div>
        )}
        {e.netProfit != null && (
          <div className={row}>
            <dt className="text-skin-muted">{e.netProfit >= 0 ? t('contracts.netProfit') : t('contracts.netLoss')}</dt>
            <dd className={`font-mono font-medium ${e.netProfit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              {formatSigned(e.netProfit, locale)} ₣
            </dd>
          </div>
        )}
      </dl>
    </div>
  )
}

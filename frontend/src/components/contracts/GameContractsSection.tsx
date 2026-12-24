import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Radio } from 'lucide-react'
import type { GameContracts } from '../../api/gameContracts'
import type { StockEntry } from '../../utils/contractEconomics'
import { activeBonus, currentContracts, evaluateGame, isStale, offerRows } from '../../utils/gameContracts'
import { intlLocale, relativeTime } from '../../utils/market'
import type { HubBook } from '../../utils/trade'
import GameContractCard from './GameContractCard'
import GameOffers from './GameOffers'
import GameSeason from './GameSeason'

interface Props {
  data: GameContracts
  stock: Map<number, StockEntry>
  hubs: HubBook[]
  hasStockData: boolean
  hubLabelOf: (hubId: string) => string
  now: number
}

/** O'yindan kelgan kontraktlar: olingani, takliflar solishtiruvi va mavsum. Ma'lumot yo'q bo'lsa — qanday olish. */
export default function GameContractsSection({ data, stock, hubs, hasStockData, hubLabelOf, now }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const active = useMemo(
    () => currentContracts(data, now).map((contract) => ({
      contract,
      economics: evaluateGame(contract.requirements, contract.reward * activeBonus(contract), stock, hubs),
    })),
    [data, now, stock, hubs],
  )
  const offers = useMemo(() => offerRows(data, stock, hubs, now), [data, stock, hubs, now])
  // Kontrakt olingan bo'lsa yangisini olib bo'lmaydi — takliflar yig'ilgan holda turadi
  const [openOffers, setOpenOffers] = useState(false)
  const showOffers = active.length === 0 || openOffers

  if (!data.capturedAt) {
    return (
      <section className="panel p-4 space-y-2 border-dark-gold/20">
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-skin-base">
          <Radio size={15} className="text-dark-gold" /> {t('contracts.game.connectTitle')}
        </h2>
        <p className="text-xs text-skin-muted">{t('contracts.game.connectText')}</p>
        <ol className="list-decimal pl-4 text-xs text-skin-muted space-y-1">
          <li>
            {t('contracts.game.connectStep1')}{' '}
            <Link to="/market" className="text-dark-gold hover:underline">{t('contracts.game.connectLink')}</Link>
          </li>
          <li>{t('contracts.game.connectStep2')}</li>
        </ol>
      </section>
    )
  }

  const stale = isStale(data.capturedAt, now)
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-skin-base">
          <Radio size={15} className="text-dark-gold self-center" /> {t('contracts.game.title')}
        </h2>
        <span className={`text-[11px] ${stale ? 'text-amber-400' : 'text-skin-muted'}`}>
          {t('contracts.game.updated', { ago: relativeTime(data.capturedAt, locale, now) })}
        </span>
      </div>
      {stale && <p className="text-xs text-amber-400/90">{t('contracts.game.stale')}</p>}

      {active.map(({ contract, economics }) => (
        <GameContractCard
          key={contract.instanceId}
          contract={contract}
          economics={economics}
          stock={stock}
          hasStockData={hasStockData}
          hubLabelOf={hubLabelOf}
          now={now}
        />
      ))}

      {offers.length > 0 ? (
        <div className="space-y-2.5">
          {active.length > 0 ? (
            <button
              type="button"
              onClick={() => setOpenOffers((v) => !v)}
              aria-expanded={showOffers}
              className="flex items-center gap-1.5 text-xs text-skin-muted hover:text-skin-base transition-colors text-left"
            >
              {showOffers ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              {t('contracts.game.offers')} ({offers.length})
            </button>
          ) : (
            <p className="text-xs text-skin-muted">{t('contracts.game.offersHint')}</p>
          )}
          {showOffers && <GameOffers rows={offers} hasStockData={hasStockData} hubLabelOf={hubLabelOf} />}
        </div>
      ) : (
        active.length === 0 && (
          <div className="panel py-6 px-4 text-center text-sm text-skin-dark">{t('contracts.game.nothing')}</div>
        )
      )}

      <GameSeason data={data} now={now} />
    </section>
  )
}

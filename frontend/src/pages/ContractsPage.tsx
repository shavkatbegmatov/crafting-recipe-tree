import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronRight, ClipboardList, LogIn, PenLine, Plus, Warehouse } from 'lucide-react'
import type { Contract } from '../api/contracts'
import { useAuth } from '../contexts/AuthContext'
import { useContracts } from '../hooks/useContracts'
import { useGameContracts } from '../hooks/useGameContracts'
import { useGameStorage } from '../hooks/useGameStorage'
import { useInventory } from '../hooks/useInventory'
import { useMarketHubs } from '../hooks/useMarket'
import { useCategories, useItems } from '../hooks/useItems'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useNow } from '../hooks/useNow'
import ContractCard from '../components/contracts/ContractCard'
import ContractEditor from '../components/contracts/ContractEditor'
import GameContractsSection from '../components/contracts/GameContractsSection'
import TelegramConnect from '../components/market/TelegramConnect'
import Spinner from '../components/ui/Spinner'
import { groupContracts, type ContractState } from '../utils/contracts'
import { buildStockMap, evaluateContract, type ContractEconomics } from '../utils/contractEconomics'
import { formatPrice, formatSigned, intlLocale } from '../utils/market'
import { hubLabel } from '../utils/trade'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'

/** Tahrirlanayotgan kontrakt: yangi, mavjud (id) yoki hech biri. */
type Editing = 'new' | number | null

export default function ContractsPage() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { user } = useAuth()
  const contentWidth = useContentWidth('max-w-4xl')
  const goBack = useGoBack('/')
  const now = useNow()
  const { data: contracts, isLoading, isError } = useContracts(!!user)
  const game = useGameContracts(!!user, true)
  const storages = useGameStorage(!!user)
  const inventory = useInventory(!!user)
  const market = useMarketHubs(!!user)
  const { data: items } = useItems(undefined)
  const { data: categories } = useCategories()
  const [editing, setEditing] = useState<Editing>(null)
  const [showCompleted, setShowCompleted] = useState(false)

  const itemOf = (id: number) => items?.find((i) => i.id === id)
  const colorOf = (code?: string) => categories?.find((c) => c.code === code)?.color || DEFAULT_CATEGORY_COLOR

  const stockMap = useMemo(() => buildStockMap(storages.data, inventory.data), [storages.data, inventory.data])
  const hasStockData = (storages.data?.length ?? 0) > 0 || (inventory.data?.length ?? 0) > 0
  const hasMarketData = market.hubs.length > 0
  const hubLabelOf = useMemo(() => {
    const byId = new Map(market.hubs.map((h) => [h.id, h]))
    return (id: string) => hubLabel(byId.get(id))
  }, [market.hubs])

  const economicsById = useMemo(() => {
    const map = new Map<number, ContractEconomics>()
    if (!contracts?.length) return map
    for (const c of contracts) {
      map.set(c.id, evaluateContract(c, stockMap, market.hubs))
    }
    return map
  }, [contracts, stockMap, market.hubs])

  const groups = useMemo(() => groupContracts(contracts ?? [], now), [contracts, now])
  const summary = useMemo(() => {
    let readyFromStock = 0
    let rewardSum = 0
    let netProfitSum = 0
    let profitCount = 0
    for (const c of groups.active) {
      if (c.reward != null) rewardSum += c.reward
      const ev = economicsById.get(c.id)
      if (ev?.readyFromStock) readyFromStock++
      if (ev?.netProfit != null) {
        netProfitSum += ev.netProfit
        profitCount++
      }
    }
    return { readyFromStock, rewardSum, netProfitSum, profitCount }
  }, [groups.active, economicsById])

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <ClipboardList size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('contracts.loginRequired')}</p>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg
            bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
        >
          <LogIn size={13} /> {t('auth.login')}
        </Link>
      </div>
    )
  }

  const renderList = (list: Contract[]) => (
    <div className="space-y-3">
      {list.map((c) =>
        editing === c.id ? (
          <ContractEditor key={c.id} initial={c} suggestFrom={contracts} onDone={() => setEditing(null)} />
        ) : (
          <ContractCard
            key={c.id}
            contract={c}
            now={now}
            itemOf={itemOf}
            colorOf={colorOf}
            economics={economicsById.get(c.id)}
            hasStockData={hasStockData}
            hasMarketData={hasMarketData}
            hubLabelOf={hubLabelOf}
            onEdit={() => setEditing(c.id)}
          />
        ),
      )}
    </div>
  )

  const section = (state: ContractState, heading: string, tone: string) =>
    groups[state].length > 0 && (
      <section className="space-y-2.5">
        <h2 className={`text-sm font-medium flex items-center gap-1.5 ${tone}`}>
          {heading} <span className="text-skin-muted">({groups[state].length})</span>
        </h2>
        {renderList(groups[state])}
      </section>
    )

  return (
    <div className={`space-y-5 ${contentWidth}`}>
      <button
        type="button"
        onClick={goBack}
        className="text-skin-muted hover:text-skin-base text-sm flex items-center gap-1 transition-colors"
      >
        <ArrowLeft size={14} /> {t('common.back')}
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-display tracking-wide text-skin-base flex items-center gap-2">
            <ClipboardList size={18} className="text-dark-gold" />
            {t('contracts.title')}
          </h1>
          <p className="text-xs text-skin-muted mt-1">{t('contracts.subtitle')}</p>
          <div className="mt-2">
            <TelegramConnect compact type="CONTRACT_DEADLINE" />
          </div>
        </div>
        {editing !== 'new' && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg
              bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
          >
            <Plus size={13} /> {t('contracts.new')}
          </button>
        )}
      </div>

      {editing === 'new' && <ContractEditor suggestFrom={contracts} onDone={() => setEditing(null)} />}

      {game.data && (
        <GameContractsSection
          data={game.data}
          stock={stockMap}
          hubs={market.hubs}
          hasStockData={hasStockData}
          hubLabelOf={hubLabelOf}
          now={now}
        />
      )}

      {game.data?.capturedAt && (contracts?.length ?? 0) > 0 && (
        <h2 className="flex items-center gap-1.5 text-sm font-medium text-skin-base">
          <PenLine size={15} className="text-dark-gold" /> {t('contracts.manualTitle')}
        </h2>
      )}

      {!isLoading && !isError && groups.active.length > 0 && (
        <div className="panel px-3.5 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
          <span className="text-skin-muted">
            {t('contracts.active')}: <b className="font-mono text-skin-base">{groups.active.length}</b>
          </span>
          {hasStockData && summary.readyFromStock > 0 && (
            <span className="flex items-center gap-1 text-green-400">
              <Warehouse size={13} />
              {t('contracts.summaryReady', { count: summary.readyFromStock })}
            </span>
          )}
          {summary.rewardSum > 0 && (
            <span className="text-skin-muted">
              {t('contracts.summaryReward')}:{' '}
              <b className="font-mono text-dark-gold">{formatPrice(summary.rewardSum, locale)} ₣</b>
            </span>
          )}
          {summary.profitCount > 0 && (
            <span className="text-skin-muted">
              {t('contracts.summaryProfit')}:{' '}
              <b className={`font-mono ${summary.netProfitSum >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {formatSigned(summary.netProfitSum, locale)} ₣
              </b>
            </span>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : isError ? (
        <div className="py-8 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : (contracts?.length ?? 0) === 0 ? (
        editing !== 'new' && (
          game.data?.capturedAt ? (
            <p className="text-xs text-skin-dark">{t('contracts.manualEmpty')}</p>
          ) : (
            <div className="panel py-10 px-4 text-center text-sm text-skin-dark">{t('contracts.empty')}</div>
          )
        )
      ) : (
        <div className="space-y-6">
          {section('active', t('contracts.active'), 'text-skin-base')}
          {section('expired', t('contracts.expired'), 'text-red-400')}
          {groups.completed.length > 0 && (
            <section className="space-y-2.5">
              <button
                type="button"
                onClick={() => setShowCompleted((v) => !v)}
                aria-expanded={showCompleted}
                className="text-sm font-medium flex items-center gap-1.5 text-green-400 hover:text-green-300 transition-colors"
              >
                {showCompleted ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                {t('contracts.completed')} <span className="text-skin-muted">({groups.completed.length})</span>
              </button>
              {showCompleted && renderList(groups.completed)}
            </section>
          )}
        </div>
      )}
    </div>
  )
}

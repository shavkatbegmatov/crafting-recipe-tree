import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronRight, ClipboardList, LogIn, Plus } from 'lucide-react'
import type { Contract } from '../api/contracts'
import { useAuth } from '../contexts/AuthContext'
import { useContracts } from '../hooks/useContracts'
import { useCategories, useItems } from '../hooks/useItems'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useNow } from '../hooks/useNow'
import ContractCard from '../components/contracts/ContractCard'
import ContractEditor from '../components/contracts/ContractEditor'
import Spinner from '../components/ui/Spinner'
import { groupContracts, type ContractState } from '../utils/contracts'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'

/** Tahrirlanayotgan kontrakt: yangi, mavjud (id) yoki hech biri. */
type Editing = 'new' | number | null

export default function ContractsPage() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const contentWidth = useContentWidth('max-w-4xl')
  const goBack = useGoBack('/')
  const now = useNow()
  const { data: contracts, isLoading, isError } = useContracts(!!user)
  const { data: items } = useItems(undefined)
  const { data: categories } = useCategories()
  const [editing, setEditing] = useState<Editing>(null)
  const [showCompleted, setShowCompleted] = useState(false)

  const itemOf = (id: number) => items?.find((i) => i.id === id)
  const colorOf = (code?: string) => categories?.find((c) => c.code === code)?.color || DEFAULT_CATEGORY_COLOR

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

  const groups = groupContracts(contracts ?? [], now)

  const renderList = (list: Contract[]) => (
    <div className="space-y-3">
      {list.map((c) =>
        editing === c.id ? (
          <ContractEditor key={c.id} initial={c} onDone={() => setEditing(null)} />
        ) : (
          <ContractCard key={c.id} contract={c} now={now} itemOf={itemOf} colorOf={colorOf} onEdit={() => setEditing(c.id)} />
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

      {editing === 'new' && <ContractEditor onDone={() => setEditing(null)} />}

      {isLoading ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : isError ? (
        <div className="py-8 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : (contracts?.length ?? 0) === 0 ? (
        editing !== 'new' && (
          <div className="panel py-10 px-4 text-center text-sm text-skin-dark">{t('contracts.empty')}</div>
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

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Calculator, ClipboardList, Clock, Loader2 } from 'lucide-react'
import { useLocalizedField } from '../hooks/useLanguage'
import { useCategories } from '../hooks/useItems'
import { useCalculator } from '../hooks/useCalculator'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useAuth } from '../contexts/AuthContext'
import { useContracts } from '../hooks/useContracts'
import { useGameContracts } from '../hooks/useGameContracts'
import { useNow } from '../hooks/useNow'
import { useGameStorage } from '../hooks/useGameStorage'
import { useInventory } from '../hooks/useInventory'
import MaterialPicker, { type PickedItem } from '../components/items/MaterialPicker'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import { formatTime } from '../utils/formatTime'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'
import { formatQty } from '../utils/decimal'
import { toCalculatorItems } from '../utils/contracts'
import { buildStockMap, toMissingCalculatorItems } from '../utils/contractEconomics'
import { currentContracts, knownRequirements, parseNeed } from '../utils/gameContracts'
import type { Contract } from '../api/contracts'
import type { GameActiveContract } from '../api/gameContracts'

const contractLabel = (c: Contract) => (c.corporation ? `${c.corporation} — ${c.title}` : c.title)

export default function CalculatorPage() {
  const { t } = useTranslation()
  const { getField } = useLocalizedField()
  const goBack = useGoBack('/')
  const contentWidth = useContentWidth('max-w-4xl')
  const { data: categories } = useCategories()

  const { user } = useAuth()
  const { data: contracts } = useContracts(!!user)
  const [searchParams, setSearchParams] = useSearchParams()
  const contractParam = Number(searchParams.get('contract')) || null
  const missingParam = searchParams.get('missing') === '1'
  const needParam = searchParams.get('need')
  const needFor = (searchParams.get('for') ?? '').slice(0, 120)
  const game = useGameContracts(!!user)
  const now = useNow()
  const storages = useGameStorage(!!user && missingParam)
  const inventory = useInventory(!!user && missingParam)

  const [selected, setSelected] = useState<PickedItem[]>([])
  /** Kalkulyatorga qoldig'i yuklangan kontrakt (banner va ro'yxat uchun); `g:` — o'yindagisi. */
  const [loaded, setLoaded] = useState<{ key: string; label: string; done: boolean } | null>(null)
  const calc = useCalculator(selected)

  const loadContract = (c: Contract) => {
    const left = toCalculatorItems(c)
    setSelected(left)
    setLoaded({ key: String(c.id), label: contractLabel(c), done: left.length === 0 })
  }
  const gameLabel = (c: GameActiveContract) => `${c.stage.company} — ${getField(c.stage.templateName, 'name')}`
  const loadGame = (c: GameActiveContract) => {
    const left = toCalculatorItems({ requirements: knownRequirements(c.requirements) })
    setSelected(left)
    setLoaded({ key: `g:${c.instanceId}`, label: gameLabel(c), done: left.length === 0 })
  }

  // "/calculator?need=ID:MIQDOR,...&for=NOM" — o'yindagi kontrakt yoki taklifdan tayyor ro'yxat.
  const appliedNeedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!needParam || appliedNeedRef.current === needParam) return
    appliedNeedRef.current = needParam
    const items = parseNeed(needParam)
    if (items.length === 0) return
    setSelected(items)
    setLoaded(needFor ? { key: '', label: needFor, done: false } : null)
  }, [needParam, needFor])

  // "/calculator?contract=ID[&missing=1]" — kontraktlar sahifasidan kelganda qoldiqni bir marta yuklaymiz.
  const appliedParamRef = useRef<string | null>(null)
  useEffect(() => {
    if (!contractParam || !contracts) return
    const key = `${contractParam}|${missingParam ? 'm' : 'r'}`
    if (appliedParamRef.current === key) return
    if (missingParam && (storages.isLoading || inventory.isLoading)) return
    const c = contracts.find((x) => x.id === contractParam)
    if (!c) return
    appliedParamRef.current = key
    if (missingParam) {
      const stock = buildStockMap(storages.data, inventory.data)
      setSelected(toMissingCalculatorItems(c, stock))
    } else {
      setSelected(toCalculatorItems(c))
    }
    setLoaded({ key: String(c.id), label: contractLabel(c), done: toCalculatorItems(c).length === 0 })
  }, [contractParam, missingParam, contracts, storages.data, storages.isLoading, inventory.data, inventory.isLoading])

  const openContracts = contracts?.filter((c) => !c.completed) ?? []
  const gameContracts = currentContracts(game.data, now).filter((c) => c.requirements.length > 0)
  const optionKeys = [...openContracts.map((c) => String(c.id)), ...gameContracts.map((c) => `g:${c.instanceId}`)]

  const colorOf = (code?: string) => categories?.find((c) => c.code === code)?.color || DEFAULT_CATEGORY_COLOR

  return (
    <div className={`space-y-5 ${contentWidth}`}>
      <button
        type="button"
        onClick={goBack}
        className="text-skin-muted hover:text-skin-base text-sm flex items-center gap-1 transition-colors"
      >
        <ArrowLeft size={14} /> {t('common.back')}
      </button>

      <div>
        <h1 className="text-xl font-display tracking-wide text-skin-base flex items-center gap-2">
          <Calculator size={18} className="text-dark-gold" />
          {t('calculator.title')}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('calculator.subtitle')}</p>
      </div>

      {/* Kontrakt talablaridan yuklash (faqat tizimga kirganlar uchun) */}
      {user && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="calc-contract" className="text-xs text-skin-muted flex items-center gap-1.5">
            <ClipboardList size={14} className="text-dark-gold" /> {t('calculator.fromContract')}
          </label>
          {optionKeys.length > 0 ? (
            <select
              id="calc-contract"
              value={loaded && optionKeys.includes(loaded.key) ? loaded.key : ''}
              onChange={(e) => {
                const g = gameContracts.find((x) => `g:${x.instanceId}` === e.target.value)
                if (g) {
                  loadGame(g)
                  setSearchParams({}, { replace: true })
                  return
                }
                const c = openContracts.find((x) => x.id === Number(e.target.value))
                if (!c) return
                loadContract(c)
                setSearchParams({ contract: String(c.id) }, { replace: true })
              }}
              className="flex-1 min-w-[12rem] bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-sm text-skin-base
                focus:outline-none focus:border-dark-gold/50"
            >
              <option value="" disabled>{t('calculator.chooseContract')}</option>
              {gameContracts.map((c) => (
                <option key={c.instanceId} value={`g:${c.instanceId}`}>
                  {t('calculator.gameContract', { name: gameLabel(c) })}
                </option>
              ))}
              {openContracts.map((c) => (
                <option key={c.id} value={c.id}>{contractLabel(c)}</option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-skin-dark">{t('calculator.noContracts')}</span>
          )}
          <Link to="/contracts" className="text-xs text-skin-muted hover:text-dark-gold transition-colors">
            {t('calculator.manageContracts')}
          </Link>
        </div>
      )}

      {loaded && (
        <div className="panel px-3 py-2 text-xs text-skin-muted border-dark-gold/30">
          {selected.length === 0 && loaded.done
            ? t('calculator.contractDone', { name: loaded.label })
            : t('calculator.contractLoaded', { name: loaded.label })}
        </div>
      )}

      <MaterialPicker
        selected={selected}
        onChange={setSelected}
        allowDecimal
        searchPlaceholder={t('calculator.search')}
        emptyHint={t('calculator.empty')}
        targetsLabel={t('calculator.targets')}
      />

      {/* Natija — birlashtirilgan xomashyo */}
      {selected.length > 0 && (
        <div className="panel overflow-hidden">
          <div className="px-4 py-2.5 border-b border-dark-border flex items-center justify-between">
            <span className="text-sm font-semibold text-skin-base">{t('calculator.result')}</span>
            {calc.isLoading && <Loader2 size={14} className="animate-spin text-dark-gold" />}
          </div>

          {calc.isError ? (
            <div className="py-8 text-center text-sm text-red-400">{t('calculator.error')}</div>
          ) : calc.rawMaterials.length === 0 && !calc.isLoading ? (
            <div className="py-8 text-center text-sm text-skin-dark">{t('calculator.noMaterials')}</div>
          ) : (
            <>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-dark-border bg-dark-bg/30 text-skin-muted">
                    <th className="text-left py-2 px-4 font-medium">{t('calculator.material')}</th>
                    <th className="text-right py-2 px-4 font-medium">{t('calculator.quantity')}</th>
                  </tr>
                </thead>
                <tbody>
                  {calc.rawMaterials.map((m) => (
                    <tr key={m.id} className="border-b border-dark-border/40 hover:bg-dark-hover/40 transition-colors">
                      <td className="py-2 px-4">
                        <div className="flex items-center gap-2.5">
                          <ItemImageIcon imageUrl={m.imageUrl} alt={getField(m, 'name')} size={22} fallbackColor={colorOf(m.categoryCode)} />
                          <span className="text-skin-base">{getField(m, 'name')}</span>
                        </div>
                      </td>
                      <td className="py-2 px-4 text-right font-mono text-dark-gold">{formatQty(m.totalQuantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center justify-between px-4 py-2.5 border-t border-dark-border text-xs">
                <span className="flex items-center gap-1.5 text-skin-muted">
                  <Clock size={13} /> {t('calculator.totalTime')}
                </span>
                <span className="font-mono text-skin-base">{formatTime(calc.totalCraftTimeSeconds)}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

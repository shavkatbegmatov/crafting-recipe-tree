import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  Boxes, CheckCircle2, AlertCircle, Check, Loader2, LogIn, ArrowLeft, ArrowDownWideNarrow, ArrowUpNarrowWide, Filter,
  History,
} from 'lucide-react'
import { useCategories } from '../hooks/useItems'
import { useCraftable } from '../hooks/useCraftable'
import { isChainCraftable, shortCount } from '../api/craftable'
import { useCraftHistory } from '../hooks/useCraft'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useAuth } from '../contexts/AuthContext'
import { useLocalizedField } from '../hooks/useLanguage'
import { useInventory, useSaveInventory } from '../hooks/useInventory'
import { useGameStorage } from '../hooks/useGameStorage'
import GameStoragePanel from '../components/items/GameStoragePanel'
import MaterialPicker, { type PickedItem } from '../components/items/MaterialPicker'
import CraftableResultCard from '../components/items/CraftableResultCard'
import ChainCraftableSection from '../components/items/ChainCraftableSection'
import CraftOrSellLine from '../components/items/CraftOrSellLine'
import BuyMissingLine from '../components/items/BuyMissingLine'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import Spinner from '../components/ui/Spinner'
import { useMarketHubs } from '../hooks/useMarket'
import { useRecipeBook } from '../hooks/useRecipeBook'
import { DEFAULT_CATEGORY_COLOR } from '../utils/constants'
import { craftOrSellAll } from '../utils/craftOrSell'
import { shoppingCost, type ShoppingCost } from '../utils/shoppingCost'
import { intlLocale } from '../utils/market'
import { sortByKey } from '../utils/trade'

export default function InventoryPage() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { user } = useAuth()
  const contentWidth = useContentWidth('max-w-4xl')
  const goBack = useGoBack('/')
  const { data: categories } = useCategories()
  const { data: inventory, refetch: refetchInventory } = useInventory(!!user)
  const { data: storages, refetch: refetchStorages } = useGameStorage(!!user)
  const [reloading, setReloading] = useState(false)
  const { data: history } = useCraftHistory(!!user)
  const saveInv = useSaveInventory()

  const [selected, setSelected] = useState<PickedItem[]>([])
  const [almostOnly, setAlmostOnly] = useState(false)
  const [gainFirst, setGainFirst] = useState(false)
  const [cheapFirst, setCheapFirst] = useState(false)
  const loadedRef = useRef(false)

  // Saqlangan inventarni bir marta local holatga ko'chiramiz.
  useEffect(() => {
    if (inventory && !loadedRef.current) {
      setSelected(inventory.map((e) => ({ id: e.itemId, quantity: e.quantity })))
      loadedRef.current = true
    }
  }, [inventory])

  // O'zgarishlarni debounce bilan avtomatik saqlaymiz (boshlang'ich yuklashdan keyin).
  useEffect(() => {
    if (!user || !loadedRef.current) return
    const handle = setTimeout(() => {
      saveInv.mutate(selected.map((s) => ({ itemId: s.id, quantity: s.quantity })))
    }, 700)
    return () => clearTimeout(handle)
    // saveInv barqaror; faqat selected o'zgarishi saqlashni boshlaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, user])

  // O'yin omboridan yangilangan inventarni sahifadagi ro'yxatga qayta yuklash.
  const reloadFromGame = async () => {
    setReloading(true)
    try {
      const [inv] = await Promise.all([refetchInventory(), refetchStorages()])
      if (inv.data) setSelected(inv.data.map((e) => ({ id: e.itemId, quantity: e.quantity })))
    } finally {
      setReloading(false)
    }
  }

  const materials = selected.map((s) => ({ itemId: s.id, quantity: s.quantity }))
  const { data, isLoading, isError } = useCraftable(materials)

  const colorOf = (code?: string) => categories?.find((c) => c.code === code)?.color || DEFAULT_CATEGORY_COLOR
  const fully = useMemo(() => data?.filter((c) => c.fullyCraftable) ?? [], [data])
  // Oraliq itemlarni ham yasab yasaladiganlar — alohida bo'lim; "deyarli"da qolmaydi
  const chainItems = data?.filter(isChainCraftable) ?? []
  const partialAll = data?.filter((c) => !c.fullyCraftable && !isChainCraftable(c)) ?? []
  const partial = almostOnly ? partialAll.filter((c) => shortCount(c) <= 2) : partialAll

  // Yasab sotish yoki xomashyoni sotish — faqat to'liq yasaladiganlar uchun, barcha hablar narxida
  const wantValue = !!user && fully.length > 0
  // "Deyarli"larda — yetmaydigan xomashyoni bozordan olish narxi
  const wantBuy = !!user && partialAll.some((c) => (c.rawShortfall?.length ?? 0) > 0)
  const market = useMarketHubs(wantValue || wantBuy)
  const recipes = useRecipeBook(wantValue)
  const values = useMemo(
    () => craftOrSellAll(fully, recipes.data ?? [], market.hubs),
    [fully, recipes.data, market.hubs],
  )
  const hubById = useMemo(() => new Map(market.hubs.map((h) => [h.id, h])), [market.hubs])
  const fullyShown = gainFirst
    ? sortByKey(fully, (c) => values.get(c.resultItemId)?.gain ?? null, true)
    : fully
  const buyCosts = useMemo(() => {
    const out = new Map<number, ShoppingCost>()
    if (market.hubs.length === 0) return out
    for (const c of data ?? []) {
      if (c.fullyCraftable || isChainCraftable(c) || !c.rawShortfall?.length) continue
      out.set(c.resultItemId, shoppingCost(c.rawShortfall.map((s) => ({ itemId: s.itemId, qty: s.quantity })), market.hubs))
    }
    return out
  }, [data, market.hubs])
  // Hammasi sotuvda bo'lsa — narxi; to'liq olib bo'lmaydiganlar oxirida
  const partialShown = cheapFirst
    ? sortByKey(partial, (c) => {
      const m = buyCosts.get(c.resultItemId)?.mixed
      return m && m.complete ? m.cost : null
    }, false)
    : partial

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <Boxes size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('inventory.loginRequired')}</p>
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
          <Boxes size={18} className="text-dark-gold" />
          {t('inventory.title')}
          {/* Saqlash indikatori */}
          {saveInv.isPending ? (
            <span className="flex items-center gap-1 text-[11px] font-normal text-skin-muted">
              <Loader2 size={11} className="animate-spin" /> {t('inventory.saving')}
            </span>
          ) : loadedRef.current && saveInv.isSuccess ? (
            <span className="flex items-center gap-1 text-[11px] font-normal text-green-400/80">
              <Check size={11} /> {t('inventory.saved')}
            </span>
          ) : null}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('inventory.subtitle')}</p>
      </div>

      {storages && storages.length > 0 && (
        <GameStoragePanel storages={storages} onReloadInventory={reloadFromGame} reloading={reloading} />
      )}

      <MaterialPicker
        selected={selected}
        onChange={setSelected}
        searchPlaceholder={t('inventory.search')}
        emptyHint={t('inventory.empty')}
        targetsLabel={t('craftable.inventory')}
      />

      {selected.length > 0 && (
        <div>
          <h2 className="text-sm font-medium text-skin-base mb-3">{t('inventory.resultsTitle')}</h2>
          {isLoading ? (
            <div className="flex justify-center py-10"><Spinner /></div>
          ) : isError ? (
            <div className="py-8 text-center text-sm text-red-400">{t('craftable.error')}</div>
          ) : fully.length === 0 && chainItems.length === 0 && partialAll.length === 0 ? (
            <div className="panel py-10 text-center text-sm text-skin-dark">
              {t('craftable.noResults')}
            </div>
          ) : (
            <div className="space-y-5">
              {fully.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-skin-base flex items-center gap-1.5">
                      <CheckCircle2 size={15} className="text-green-400" />
                      {t('craftable.canCraft')} <span className="text-skin-muted">({fully.length})</span>
                    </h3>
                    {values.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setGainFirst((v) => !v)}
                        aria-pressed={gainFirst}
                        title={t('inventory.craftValue.sortGainHint')}
                        className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                          gainFirst
                            ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                            : 'text-skin-muted border-dark-border hover:text-skin-base hover:border-dark-border-hover'
                        }`}
                      >
                        <ArrowDownWideNarrow size={11} /> {t('inventory.craftValue.sortGain')}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {fullyShown.map((c) => (
                      <CraftableResultCard key={c.resultItemId} item={c} categoryColor={colorOf(c.categoryCode)}>
                        {values.has(c.resultItemId) && (
                          <CraftOrSellLine value={values.get(c.resultItemId) ?? null} hubById={hubById} locale={locale} />
                        )}
                      </CraftableResultCard>
                    ))}
                  </div>
                </div>
              )}
              <ChainCraftableSection items={chainItems} colorOf={colorOf} heading="h3" />
              {partialAll.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-skin-base flex items-center gap-1.5">
                      <AlertCircle size={15} className="text-amber-400" />
                      {t('craftable.almost')} <span className="text-skin-muted">({partial.length})</span>
                    </h3>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {buyCosts.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setCheapFirst((v) => !v)}
                          aria-pressed={cheapFirst}
                          title={t('inventory.buyMissing.sortCheapHint')}
                          className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                            cheapFirst
                              ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                              : 'text-skin-muted border-dark-border hover:text-skin-base hover:border-dark-border-hover'
                          }`}
                        >
                          <ArrowUpNarrowWide size={11} /> {t('inventory.buyMissing.sortCheap')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAlmostOnly((v) => !v)}
                        aria-pressed={almostOnly}
                        className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                          almostOnly
                            ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                            : 'text-skin-muted border-dark-border hover:text-skin-base hover:border-dark-border-hover'
                        }`}
                      >
                        <Filter size={11} /> {t('craftable.almostOnly')}
                      </button>
                    </div>
                  </div>
                  {partial.length === 0 ? (
                    <p className="text-xs text-skin-dark py-3 text-center">{t('craftable.almostNone')}</p>
                  ) : (
                    <div className="space-y-2.5">
                      {partialShown.map((c) => {
                        const cost = buyCosts.get(c.resultItemId)
                        const nameOf = (id: number) => {
                          const s = c.rawShortfall?.find((x) => x.itemId === id)
                          return s ? getField(s, 'name') : `#${id}`
                        }
                        return (
                          <CraftableResultCard key={c.resultItemId} item={c} categoryColor={colorOf(c.categoryCode)}>
                            {cost && <BuyMissingLine cost={cost} nameOf={nameOf} hubById={hubById} locale={locale} />}
                          </CraftableResultCard>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Kraft tarixi — bulk craft yozuvlari (eng yangisi avval) */}
      {history && history.content.length > 0 && (
        <div>
          <h2 className="text-sm font-medium text-skin-base mb-3 flex items-center gap-1.5">
            <History size={15} className="text-dark-gold" /> {t('history.title')}
          </h2>
          <div className="space-y-1.5">
            {history.content.map((log) => (
              <div key={log.id} className="flex items-center gap-2.5 py-1.5 px-2 rounded-md bg-dark-bg/40 text-sm">
                <ItemImageIcon
                  imageUrl={log.imageUrl}
                  alt={getField(log, 'resultItemName')}
                  size={20}
                  fallbackColor={colorOf(log.categoryCode)}
                />
                <Link
                  to={`/items/${log.resultItemId}`}
                  className="flex-1 text-skin-base hover:text-skin-accent truncate transition-colors"
                >
                  {getField(log, 'resultItemName')}
                </Link>
                <span className="text-xs font-mono text-dark-gold shrink-0">×{log.resultQuantity}</span>
                <span className="text-[11px] text-skin-dark shrink-0">
                  {new Date(log.craftedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

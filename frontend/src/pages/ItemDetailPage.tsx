import { useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLocalizedField } from '../hooks/useLanguage'
import { useGoBack } from '../hooks/useGoBack'
import { useItem, useUsedIn, useCategories, useTags } from '../hooks/useItems'
import { useAuth } from '../contexts/AuthContext'
import DeleteItemDialog from '../components/items/DeleteItemDialog'
import { updateItem, setItemTags } from '../api/items'
import { useQueryClient } from '@tanstack/react-query'
import RecipeTree from '../components/tree/RecipeTree'
import RawTotals from '../components/tree/RawTotals'
import CraftPlanPanel from '../components/tree/CraftPlanPanel'
import CategoryBadge from '../components/ui/CategoryBadge'
import NotInGameBadge from '../components/ui/NotInGameBadge'
import ItemImageIcon from '../components/ui/ItemImageIcon'
import Spinner from '../components/ui/Spinner'
import { ArrowLeft, ArrowRight, Clock, Beaker, Pencil, Save, X, Loader2, Check, Download, GitBranchPlus, Trash2 } from 'lucide-react'
import { downloadExport } from '../api/portage'
import ImageUpload from '../components/items/ImageUpload'
import SafeImage from '../components/ui/SafeImage'
import RecipeEditor from '../components/items/RecipeEditor'
import RecipeHistorySection from '../components/items/RecipeHistorySection'
import ItemMarketPanel from '../components/market/ItemMarketPanel'
import MiningSitesPanel from '../components/items/MiningSitesPanel'
import ProcessingPanel from '../components/items/ProcessingPanel'
import { useContentWidth } from '../hooks/useContentWidth'

export default function ItemDetailPage() {
  const { t } = useTranslation()
  const { getField } = useLocalizedField()
  const goBack = useGoBack('/')
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  const [deleting, setDeleting] = useState(false)
  const contentWidth = useContentWidth('max-w-7xl')
  const { id } = useParams<{ id: string }>()
  const itemId = Number(id)
  const { data: item, isLoading, error } = useItem(itemId)
  const { data: usedIn } = useUsedIn(itemId)
  const { data: categories } = useCategories()
  const { data: allTags } = useTags()
  const queryClient = useQueryClient()

  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([])
  const [craftQuantity, setCraftQuantity] = useState<number>(1)
  const [editingRecipe, setEditingRecipe] = useState<boolean>(false)

  // Edit mode state
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [editData, setEditData] = useState({
    categoryId: 0,
    name: '', nameUz: '', nameEn: '', nameUzCyr: '',
    description: '', descriptionUz: '', descriptionEn: '', descriptionUzCyr: '',
    gameCode: '',
  })
  // "O'yinda bor" belgisi — matnli maydonlardan alohida (updateField faqat satr qabul qiladi).
  const [editInGame, setEditInGame] = useState(true)
  const [saveError, setSaveError] = useState<string | null>(null)

  const startEdit = () => {
    if (!item) return
    const cat = categories?.find((c) => c.code === item.categoryCode)
    setEditData({
      categoryId: cat?.id || 0,
      name: item.name || '',
      nameUz: item.nameUz || '',
      nameEn: item.nameEn || '',
      nameUzCyr: item.nameUzCyr || '',
      description: item.description || '',
      descriptionUz: item.descriptionUz || '',
      descriptionEn: item.descriptionEn || '',
      descriptionUzCyr: item.descriptionUzCyr || '',
      gameCode: item.gameCode || '',
    })
    setEditInGame(item.inGame !== false)
    setSelectedTagIds(item.tags?.map((t) => t.id) || [])
    setEditing(true)
    setSaved(false)
    setSaveError(null)
  }

  const cancelEdit = () => {
    setEditing(false)
    setSaved(false)
    setSaveError(null)
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      await updateItem(itemId, {
        ...editData,
        categoryId: Number(editData.categoryId) || undefined,
        inGame: editInGame,
      })
      await setItemTags(itemId, selectedTagIds)
      queryClient.invalidateQueries({ queryKey: ['item', itemId] })
      queryClient.invalidateQueries({ queryKey: ['items'] })
      setSaved(true)
      setTimeout(() => { setEditing(false); setSaved(false) }, 1000)
    } catch (e) {
      // Masalan o'yin kodi boshqa itemda band — backend sababini qaytaradi.
      const err = e as { response?: { data?: { message?: string } }; message?: string }
      setSaveError(err?.response?.data?.message ?? err?.message ?? String(e))
    } finally {
      setSaving(false)
    }
  }

  const updateField = (field: string, value: string) => {
    setEditData((prev) => ({ ...prev, [field]: value }))
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner className="w-8 h-8" />
      </div>
    )
  }

  if (error || !item) {
    return (
      <div className="text-center py-20">
        <p className="text-red-400 mb-4">{t('detail.notFound')}</p>
        <Link to="/" className="text-dark-gold hover:underline text-sm flex items-center gap-1 justify-center">
          <ArrowLeft size={14} /> {t('detail.goHome')}
        </Link>
      </div>
    )
  }

  const itemName = getField(item, 'name')
  const itemDesc = getField(item, 'description')

  const showCraftBlocks = !editing && item.categoryCode !== 'RAW'
  const showUsedIn = !editing && !!usedIn && usedIn.length > 0
  const supplementaryCount = (showCraftBlocks ? 2 : 0) + (showUsedIn ? 1 : 0)
  const supplementaryGridCols =
    supplementaryCount >= 3
      ? 'xl:grid-cols-3'
      : supplementaryCount === 2
        ? 'xl:grid-cols-2'
        : ''

  return (
    <div className={`space-y-6 ${contentWidth}`}>
      <button
        type="button"
        onClick={goBack}
        className="text-skin-muted hover:text-skin-base text-sm flex items-center gap-1 transition-colors"
      >
        <ArrowLeft size={14} /> {t('detail.back')}
      </button>

      {/* Item info */}
      <div className="panel overflow-hidden xl:flex">
        {item.imageUrl && (
          <div className="bg-dark-panel flex items-center justify-center p-4 overflow-hidden xl:w-80 xl:shrink-0 xl:border-r xl:border-dark-border xl:self-stretch">
            <SafeImage
              src={item.imageUrl}
              alt={itemName}
              containerClassName={item.imageUrl.endsWith('.png')
                ? 'w-16 h-16'
                : 'max-w-md w-full min-h-[200px]'
              }
              className={item.imageUrl.endsWith('.png')
                ? 'w-16 h-16 object-contain'
                : 'max-w-md w-full h-auto rounded'
              }
              iconSize={item.imageUrl.endsWith('.png') ? 32 : 56}
            />
          </div>
        )}
        <div className="p-5 flex-1 min-w-0">
          {/* Header with edit button */}
          {/* Telefonda tugmalar sig'masa, keyingi qatorga o'tadi (panel overflow-hidden — aks holda kesiladi) */}
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 mb-3">
            <h1 className="text-xl font-display tracking-wide text-skin-base min-w-0 break-words">{itemName}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {item.inGame === false && <NotInGameBadge size="md" />}
              <CategoryBadge code={item.categoryCode} size="md" />
              {isAdmin && !editing && (
                <>
                  <button
                    onClick={() => downloadExport({ ids: [itemId], withDependencies: true })}
                    className="flex items-center gap-1 text-xs text-skin-muted hover:text-dark-gold transition-colors border border-dark-border rounded px-2 py-1 hover:border-dark-gold/40"
                    title={t('portage.export.download')}
                  >
                    <Download size={12} />
                    {t('portage.tab.export')}
                  </button>
                  {item.categoryCode !== 'RAW' && (
                    <button
                      onClick={() => setEditingRecipe((v) => !v)}
                      className={`flex items-center gap-1 text-xs transition-colors border rounded px-2 py-1 ${
                        editingRecipe
                          ? 'bg-dark-gold/15 text-dark-gold border-dark-gold/40'
                          : 'text-skin-muted hover:text-dark-gold border-dark-border hover:border-dark-gold/40'
                      }`}
                      title={t('recipeEditor.toggleTitle')}
                    >
                      <GitBranchPlus size={12} />
                      {t('recipeEditor.button')}
                    </button>
                  )}
                  <button
                    onClick={startEdit}
                    className="flex items-center gap-1 text-xs text-skin-muted hover:text-dark-gold transition-colors border border-dark-border rounded px-2 py-1 hover:border-dark-gold/40"
                  >
                    <Pencil size={12} />
                    {t('edit.button')}
                  </button>
                  <button
                    onClick={() => setDeleting(true)}
                    className="flex items-center gap-1 text-xs text-red-400/80 hover:text-red-400 transition-colors border border-red-400/25 rounded px-2 py-1 hover:border-red-400/50"
                    title={t('itemCreate.deleteOneConfirm')}
                  >
                    <Trash2 size={12} />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Chiqmagan item: izoh sichqoncha ostida emas, ochiq ko'rinsin (telefonda tooltip yo'q). */}
          {item.inGame === false && !editing && (
            <p className="text-xs text-skin-muted -mt-1 mb-3">{t('notInGame.hint')}</p>
          )}

          {/* Edit mode */}
          {editing ? (
            <div className="space-y-4 mt-4">
              {/* Category selector + o'yin kodi */}
              <div className="flex flex-wrap gap-3">
                <div className="w-full sm:w-64">
                  <label className="block text-xs text-skin-muted mb-1">{t('edit.category')}</label>
                  <select
                    value={editData.categoryId}
                    onChange={(e) => updateField('categoryId', e.target.value)}
                    className="w-full bg-dark-bg border border-dark-border rounded px-3 py-2 text-sm text-skin-base focus:outline-none focus:border-dark-gold/50"
                  >
                    {categories?.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {getField(cat, 'name')} ({cat.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-full sm:w-64">
                  <label className="block text-xs text-skin-muted mb-1">{t('edit.gameCode')}</label>
                  <input
                    value={editData.gameCode}
                    onChange={(e) => updateField('gameCode', e.target.value)}
                    placeholder="MeteoricIron"
                    title={t('edit.gameCodeHint')}
                    spellCheck={false}
                    className="w-full bg-dark-bg border border-dark-border rounded px-3 py-2 text-sm text-skin-base focus:outline-none focus:border-dark-gold/50 font-mono"
                  />
                </div>
                <label
                  className="flex items-center gap-2 text-sm text-skin-base cursor-pointer sm:self-end sm:pb-2"
                  title={t('edit.inGameHint')}
                >
                  <input
                    type="checkbox"
                    checked={editInGame}
                    onChange={(e) => setEditInGame(e.target.checked)}
                    className="rounded border-dark-border bg-dark-bg accent-[#c8a050]"
                  />
                  {t('edit.inGame')}
                </label>
              </div>

              {/* Tags */}
              <div>
                <label className="block text-xs text-skin-muted mb-2">{t('edit.tags')}</label>
                <div className="flex flex-wrap gap-1.5">
                  {allTags?.map((tag) => {
                    const selected = selectedTagIds.includes(tag.id)
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => setSelectedTagIds((prev) =>
                          selected ? prev.filter((id) => id !== tag.id) : [...prev, tag.id]
                        )}
                        className="text-xs px-2.5 py-1 rounded-full border transition-colors"
                        style={selected ? {
                          backgroundColor: `${tag.color}25`,
                          color: tag.color,
                          borderColor: `${tag.color}60`,
                        } : {
                          backgroundColor: 'transparent',
                          color: '#5a4e3a',
                          borderColor: '#3a3228',
                        }}
                      >
                        {getField(tag, 'name')}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {[
                  { key: 'name', label: t('edit.nameRu') },
                  { key: 'nameUz', label: t('edit.nameUz') },
                  { key: 'nameEn', label: t('edit.nameEn') },
                  { key: 'nameUzCyr', label: t('edit.nameUzCyr') },
                ].map(({ key, label }) => (
                  <div key={key}>
                    <label className="block text-xs text-skin-muted mb-1">{label}</label>
                    <input
                      value={editData[key as keyof typeof editData]}
                      onChange={(e) => updateField(key, e.target.value)}
                      className="w-full bg-dark-bg border border-dark-border rounded px-3 py-2 text-sm text-skin-base focus:outline-none focus:border-dark-gold/50"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {[
                  { key: 'description', label: t('edit.descRu') },
                  { key: 'descriptionUz', label: t('edit.descUz') },
                  { key: 'descriptionEn', label: t('edit.descEn') },
                  { key: 'descriptionUzCyr', label: t('edit.descUzCyr') },
                ].map(({ key, label }) => (
                  <div key={key}>
                    <label className="block text-xs text-skin-muted mb-1">{label}</label>
                    <textarea
                      value={editData[key as keyof typeof editData]}
                      onChange={(e) => updateField(key, e.target.value)}
                      rows={2}
                      className="w-full bg-dark-bg border border-dark-border rounded px-3 py-2 text-sm text-skin-base focus:outline-none focus:border-dark-gold/50 resize-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex items-center gap-1.5 px-4 py-2 rounded text-sm font-medium bg-dark-gold/20 text-dark-gold border border-dark-gold/40 hover:bg-dark-gold/30 transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />}
                  {saving ? t('edit.saving') : saved ? t('edit.saved') : t('edit.save')}
                </button>
                <button
                  onClick={cancelEdit}
                  className="flex items-center gap-1.5 px-4 py-2 rounded text-sm text-skin-muted border border-dark-border hover:text-skin-base hover:border-[#4a4238] transition-colors"
                >
                  <X size={14} />
                  {t('edit.cancel')}
                </button>
              </div>
              {saveError && (
                <p className="text-sm text-red-300 bg-red-500/10 border border-red-500/30 rounded px-3 py-2">
                  {saveError}
                </p>
              )}
            </div>
          ) : (
            <>
              {itemDesc && (
                <p className="text-sm text-skin-muted mb-4">{itemDesc}</p>
              )}

              {/* Tags display */}
              {item.tags && item.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {item.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="text-xs px-2.5 py-1 rounded-full border"
                      style={{
                        backgroundColor: `${tag.color}20`,
                        color: tag.color,
                        borderColor: `${tag.color}40`,
                      }}
                    >
                      {getField(tag, 'name')}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-4">
                  {item.craftTimeSeconds > 0 && (
                    <div className="flex items-center gap-1.5 text-skin-muted">
                      <Clock size={14} />
                      <span>{t('detail.craftTime')}</span>
                      <span className="font-mono text-skin-base">{item.craftTimeSeconds}s</span>
                    </div>
                  )}
                </div>
                {isAdmin && <ImageUpload itemId={itemId} />}
              </div>

              {item.ingredients && item.ingredients.length > 0 && (
                <div className="mt-4 pt-4 border-t border-dark-border">
                  <h3 className="text-xs font-medium text-skin-muted mb-2 flex items-center gap-1.5">
                    <Beaker size={13} />
                    {t('detail.directIngredients')}
                  </h3>
                  <div className="space-y-1.5 lg:grid lg:grid-cols-2 lg:gap-x-6 lg:gap-y-1.5 lg:space-y-0">
                    {item.ingredients.map((ing) => {
                      const ingCat = categories?.find((c) => c.code === ing.ingredientCategory)
                      const ingName = getField(ing, 'ingredientName')
                      return (
                        <div key={ing.ingredientItemId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <ItemImageIcon
                            imageUrl={ing.ingredientImageUrl}
                            alt={ingName}
                            size={22}
                            fallbackColor={ingCat?.color}
                          />
                          <Link
                            to={`/items/${ing.ingredientItemId}`}
                            className="text-skin-base hover:text-dark-gold hover:underline transition-colors"
                          >
                            {ingName}
                          </Link>
                          <span className="text-[#3a3228]">—</span>
                          <span className="font-mono text-skin-muted">
                            {ing.quantity % 1 === 0 ? ing.quantity : Number(ing.quantity).toFixed(4)}
                          </span>
                          <CategoryBadge code={ing.ingredientCategory} />
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Delete confirmation (admin) */}
      {deleting && (
        <DeleteItemDialog
          itemId={itemId}
          itemName={itemName}
          onClose={() => setDeleting(false)}
          // O'chirilgan itemning sahifasida qolib bo'lmaydi — bosh sahifaga qaytamiz.
          onDeleted={() => { setDeleting(false); navigate('/', { replace: true }) }}
        />
      )}

      {/* Recipe editor (admin) */}
      {!editing && editingRecipe && isAdmin && item.categoryCode !== 'RAW' && (
        <RecipeEditor
          itemId={itemId}
          itemName={itemName}
          onClose={() => setEditingRecipe(false)}
        />
      )}

      {/* Supplementary blocks: tree, raw totals, used-in */}
      {supplementaryCount > 0 && (
        <div className={`grid grid-cols-1 gap-6 ${supplementaryGridCols}`}>
          {showCraftBlocks && (
            <RecipeTree
              itemId={itemId}
              quantity={craftQuantity}
              onQuantityChange={setCraftQuantity}
            />
          )}
          {showCraftBlocks && (
            <RawTotals
              itemId={itemId}
              itemName={itemName}
              quantity={craftQuantity}
              onQuantityChange={setCraftQuantity}
            />
          )}
          {showCraftBlocks && (
            <div className="md:col-span-full">
              <CraftPlanPanel itemId={itemId} />
            </div>
          )}
          {showUsedIn && (
            <div className="panel p-5">
              <h2 className="text-sm font-semibold text-skin-base mb-3 flex items-center gap-2">
                <ArrowRight size={16} className="text-skin-muted" />
                {t('detail.usedIn')}
              </h2>
              <div className="space-y-1.5">
                {usedIn!.map((u) => {
                  const usedInName = getField(u, 'itemName')
                  const usedInColor =
                    categories?.find((c) => c.code === u.categoryCode)?.color
                  return (
                    <div key={u.itemId} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <ItemImageIcon
                        imageUrl={u.imageUrl}
                        alt={usedInName}
                        size={22}
                        fallbackColor={usedInColor}
                      />
                      <Link
                        to={`/items/${u.itemId}`}
                        className="hover:underline transition-colors"
                        style={{ color: usedInColor || '#d4c4a0' }}
                      >
                        {usedInName}
                      </Link>
                      <span className="font-mono text-skin-muted">
                        x{u.quantity % 1 === 0 ? u.quantity : Number(u.quantity).toFixed(4)}
                      </span>
                      <CategoryBadge code={u.categoryCode} />
                      {u.inGame === false && <NotInGameBadge />}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mineral qaysi yo'ldoshlarda qaziladi — o'yin kodi minerallar ro'yxatida bo'lsa */}
      {!editing && <MiningSitesPanel gameCode={item.gameCode} />}

      {/* O'yindagi hablar narxlari — item birorta habda bo'lsa */}
      {!editing && <ItemMarketPanel itemId={itemId} />}

      {/* Xomashyoni o'zini sotish yoki undan yasab sotish — item retseptlarda ishlatilsa */}
      {!editing && <ProcessingPanel itemId={itemId} />}

      {/* Recipe history (versions) */}
      {!editing && item.categoryCode !== 'RAW' && <RecipeHistorySection itemId={itemId} />}
    </div>
  )
}

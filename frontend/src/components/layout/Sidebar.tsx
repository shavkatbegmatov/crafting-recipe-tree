import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useItems, useCategories } from '../../hooks/useItems'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useState, useCallback, useEffect, useMemo } from 'react'
import SearchBar from '../items/SearchBar'
import { DEFAULT_CATEGORY_COLOR } from '../../utils/constants'
import ItemImageIcon from '../ui/ItemImageIcon'
import NotInGameBadge from '../ui/NotInGameBadge'
import { X } from 'lucide-react'

interface Props {
  isOpen: boolean
  onClose: () => void
}

export default function Sidebar({ isOpen, onClose }: Props) {
  const { t } = useTranslation()
  const { getField } = useLocalizedField()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const { id } = useParams()
  const navigate = useNavigate()
  // Itemlar filtrsiz olinadi va kategoriya bo'yicha shu yerda ajratiladi.
  // Boshqa sahifalar ham aynan shu so'rovni ishlatadi, ya'ni kesh baham ko'riladi
  // va kategoriya bosilganda yangi so'rov ketmaydi.
  const { data: items, isLoading } = useItems()
  const { data: categories } = useCategories()

  const handleSearch = useCallback((val: string) => setSearch(val), [])

  // Kategoriyalar versiyaga bog'lanmagan (global), itemlar esa bog'langan.
  // Shuning uchun filtrlarda faqat JORIY VERSIYADA itemi bor kategoriyalar ko'rsatiladi —
  // aks holda har versiyada begona va bo'sh kategoriyalar osilib turardi.
  const presentCodes = useMemo(
    () => new Set((items ?? []).map((i) => i.categoryCode)),
    [items],
  )
  const visibleCategories = useMemo(
    () => (categories ?? []).filter((c) => presentCodes.has(c.code)),
    [categories, presentCodes],
  )

  // Versiya almashganda tanlangan kategoriya yo'q bo'lib qolishi mumkin —
  // u holda ro'yxat bo'sh ko'rinib, qaytish tugmasi ham yo'qolardi.
  useEffect(() => {
    if (filter && items && !presentCodes.has(filter)) {
      setFilter('')
    }
  }, [filter, items, presentCodes])

  const filteredItems = items?.filter(
    (item) =>
      (!filter || item.categoryCode === filter) &&
      (!search || getField(item, 'name').toLowerCase().includes(search.toLowerCase())),
  )

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/60 z-[48] lg:hidden" onClick={onClose} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-[49] h-[100dvh] lg:sticky lg:top-14 lg:h-[calc(100dvh-3.5rem)] lg:z-20 w-[280px] bg-dark-card border-r border-dark-border flex flex-col shrink-0 transition-transform duration-200 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-3 border-b border-dark-border">
          <div className="flex items-center justify-between mb-3 lg:hidden">
            <span className="text-sm font-medium text-skin-base">{t('sidebar.elements')}</span>
            <button onClick={onClose} className="text-skin-muted hover:text-skin-base">
              <X size={18} />
            </button>
          </div>
          <SearchBar value={search} onChange={handleSearch} />
          <div className="flex flex-wrap gap-1.5 mt-3">
            <button
              onClick={() => setFilter('')}
              className={`text-xs px-2.5 py-1 rounded-md transition-colors border ${
                filter === ''
                  ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                  : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-[#4a4238]'
              }`}
            >
              {t('sidebar.all')}
            </button>
            {visibleCategories.map((cat) => (
              <button
                key={cat.code}
                onClick={() => setFilter(cat.code)}
                className={`text-xs px-2.5 py-1 rounded-md transition-colors border ${
                  filter === cat.code
                    ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                    : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-[#4a4238]'
                }`}
              >
                {getField(cat, 'name')}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-none p-2">
          {isLoading ? (
            <div className="text-center text-skin-muted text-xs py-4">{t('sidebar.loading')}</div>
          ) : (
            <div className="space-y-0.5">
              {filteredItems?.map((item) => {
                const cat = categories?.find((c) => c.code === item.categoryCode)
                const dotColor = cat?.color || DEFAULT_CATEGORY_COLOR
                const isActive = String(item.id) === id
                const itemName = getField(item, 'name')
                const notInGame = item.inGame === false

                return (
                  <button
                    key={item.id}
                    onClick={() => { navigate(`/items/${item.id}`); onClose() }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-md text-sm flex items-center gap-2.5 transition-all border-l-2 ${
                      isActive
                        ? 'bg-gradient-to-r from-dark-gold/15 to-transparent text-skin-base border-dark-gold shadow-[inset_0_0_14px_rgba(200,160,80,0.10)]'
                        : 'text-skin-muted hover:text-skin-base hover:bg-dark-bg border-transparent'
                    } ${notInGame && !isActive ? 'opacity-60' : ''}`}
                  >
                    <ItemImageIcon
                      imageUrl={item.imageUrl}
                      alt={itemName}
                      size={24}
                      fallbackColor={dotColor}
                    />
                    <span className="truncate">{itemName}</span>
                    {notInGame && <NotInGameBadge iconOnly />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}

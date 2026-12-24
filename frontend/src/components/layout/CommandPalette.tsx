import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  BarChart3,
  Bell,
  Bot as BotIcon,
  Calculator,
  CandlestickChart,
  ClipboardList,
  Clock,
  Coins,
  Database,
  GitCompare,
  Globe2,
  Home,
  Map as MapIcon,
  MessageCircle,
  Package,
  Plus,
  Receipt,
  Route as RouteIcon,
  ScrollText,
  Search,
  Shield,
  ShieldQuestion,
  Star,
  Store,
  Tag as TagIcon,
  Users,
  Wand2,
  X,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useItems, useCategories } from '../../hooks/useItems'
import { useItemLabels } from '../../hooks/useItemLabels'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useMarketBases } from '../../hooks/useMarket'
import { useContracts } from '../../hooks/useContracts'
import { useGameContracts } from '../../hooks/useGameContracts'
import { useMapBots } from '../../hooks/useMap'
import ItemImageIcon from '../ui/ItemImageIcon'
import { DEFAULT_CATEGORY_COLOR } from '../../utils/constants'
import { botFocus, botLabel, botPosition, formatCoord } from '../../utils/mapBots'
import { SATELLITES, satelliteAtCell, satelliteBounds, satelliteName } from '../../utils/mapSatellites'
import { humanizeCode, intlLocale, laterIso, relativeTime } from '../../utils/market'
import { hubLabel } from '../../utils/trade'
import {
  readRecentCommandIds,
  recordRecentCommandId,
  searchCommands,
  type CommandEntry,
  type CommandGroup,
} from '../../utils/commandSearch'
import { isCommandPaletteShortcut } from '../../utils/commandShortcut'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function EntryIcon({ entry, isRecent }: { entry: CommandEntry; isRecent: boolean }) {
  if (entry.group === 'items') {
    return (
      <ItemImageIcon
        imageUrl={entry.imageUrl}
        alt={entry.title}
        fallbackColor={entry.color || DEFAULT_CATEGORY_COLOR}
        size={22}
      />
    )
  }
  const cls = 'w-4 h-4 shrink-0 text-dark-gold'
  switch (entry.icon) {
    case 'home': return <Home className={cls} />
    case 'market': return <CandlestickChart className={cls} />
    case 'trade': return <RouteIcon className={cls} />
    case 'history': return <Receipt className={cls} />
    case 'bell': return <Bell className={cls} />
    case 'profit': return <Coins className={cls} />
    case 'contracts': return <ClipboardList className={cls} />
    case 'map': return <MapIcon className={cls} />
    case 'inventory': return <Package className={cls} />
    case 'calculator': return <Calculator className={cls} />
    case 'craftable': return <Wand2 className={cls} />
    case 'favorites': return <Star className={cls} />
    case 'compare': return <GitCompare className={cls} />
    case 'hub': return <Store className={cls} />
    case 'satellite': return <Globe2 className={cls} />
    case 'bot': return <BotIcon className={cls} />
    case 'adminStats': return <BarChart3 className={cls} />
    case 'adminUsers': return <Users className={cls} />
    case 'adminItems': return <Plus className={cls} />
    case 'adminCategories': return <Shield className={cls} />
    case 'adminPortage': return <Package className={cls} />
    case 'adminVersions': return <TagIcon className={cls} />
    case 'adminAudit': return <ScrollText className={cls} />
    case 'adminAccess': return <ShieldQuestion className={cls} />
    case 'adminChat': return <MessageCircle className={cls} />
    case 'adminBackup': return <Database className={cls} />
    default: return isRecent ? <Clock className={cls} /> : <Search className={cls} />
  }
}

export default function CommandPalette({ open, onOpenChange }: Props) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const locale = intlLocale(lang)
  const navigate = useNavigate()
  const { getField } = useLocalizedField()
  const { isAdmin, isSuperAdmin } = useAuth()

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [recentIds, setRecentIds] = useState<string[]>([])

  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef(new Map<string, HTMLButtonElement>())

  // Ma'lumotlar: item va kategoriyalar Sidebar keshidan, qolganlari faqat oyna ochilganda yuklanadi
  const { data: items } = useItems()
  const { itemName } = useItemLabels()
  const { data: categories } = useCategories()
  const { data: bases } = useMarketBases(open)
  const { data: contracts } = useContracts(open)
  const { data: gameContracts } = useGameContracts(open)
  const { data: botsData } = useMapBots(24, open)

  // Ctrl+K / ⌘K (kirillcha Ctrl+Л ham `KeyK` orqali ishlaydi)
  useEffect(() => {
    function handleGlobalKey(e: KeyboardEvent) {
      if (isCommandPaletteShortcut(e)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', handleGlobalKey)
    return () => window.removeEventListener('keydown', handleGlobalKey)
  }, [open, onOpenChange])

  // Boshqa menyular bilan uyg'unlik: ochilganda xabar berish va holatni yangilash
  useEffect(() => {
    if (!open) return
    window.dispatchEvent(new CustomEvent('app:menu-open', { detail: 'command' }))
    setQuery('')
    setActiveIndex(0)
    setRecentIds(readRecentCommandIds())
    const id = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(id)
  }, [open])

  useEffect(() => {
    function onOtherMenuOpen(e: Event) {
      if ((e as CustomEvent).detail !== 'command') onOpenChange(false)
    }
    window.addEventListener('app:menu-open', onOtherMenuOpen)
    return () => window.removeEventListener('app:menu-open', onOtherMenuOpen)
  }, [onOpenChange])

  const entries = useMemo<CommandEntry[]>(() => {
    if (!open) return []
    const out: CommandEntry[] = []

    const tradeTitle = t('trade.menuLink')
    const profitTitle = t('profit.menuLink')
    const adminSubtitle = t('command.adminSubtitle')

    // 1. Asosiy va qo'shimcha sahifalar
    out.push(
      {
        id: 'page:home',
        group: 'pages',
        title: t('command.pageHome'),
        to: '/',
        keywords: ['главная', 'обзор', 'home', 'bosh sahifa', 'dashboard'],
        quick: true,
        icon: 'home',
      },
      {
        id: 'page:market',
        group: 'pages',
        title: t('market.menuLink'),
        to: '/market',
        keywords: ['маркет', 'рынок', 'цены', 'market', 'bozor', 'narx'],
        quick: true,
        icon: 'market',
      },
      {
        id: 'page:trade',
        group: 'pages',
        title: tradeTitle,
        to: '/trade',
        keywords: ['торговля', 'маршруты', 'рейс', 'trade', 'savdo', 'yo\'llar'],
        quick: true,
        icon: 'trade',
      },
      {
        id: 'page:profit',
        group: 'pages',
        title: profitTitle,
        to: '/profit',
        keywords: ['прибыль', 'крафт', 'profit', 'foyda'],
        quick: true,
        icon: 'profit',
      },
      {
        id: 'page:contracts',
        group: 'pages',
        title: t('contracts.menuLink'),
        to: '/contracts',
        keywords: ['контракты', 'contracts', 'kontraktlar'],
        quick: true,
        icon: 'contracts',
      },
      {
        id: 'page:map',
        group: 'pages',
        title: t('map.menuLink'),
        to: '/map',
        keywords: ['карта', 'месторождения', 'руда', 'map', 'xarita', 'kon'],
        quick: true,
        icon: 'map',
      },
      {
        id: 'page:inventory',
        group: 'pages',
        title: t('inventory.menuLink'),
        to: '/inventory',
        keywords: ['инвентарь', 'склад', 'inventory', 'ombor'],
        quick: true,
        icon: 'inventory',
      },
      {
        id: 'page:calculator',
        group: 'pages',
        title: t('calculator.menuLink'),
        to: '/calculator',
        keywords: ['калькулятор', 'calculator', 'kalkulyator'],
        quick: true,
        icon: 'calculator',
      },
      {
        id: 'page:craftable',
        group: 'pages',
        title: t('craftable.menuLink'),
        to: '/craftable',
        keywords: ['что скрафтить', 'craftable', 'nima yasash'],
        icon: 'craftable',
      },
      {
        id: 'page:favorites',
        group: 'pages',
        title: t('favorites.menuLink'),
        to: '/favorites',
        keywords: ['избранное', 'favorites', 'sevimlilar'],
        icon: 'favorites',
      },
      {
        id: 'page:compare',
        group: 'pages',
        title: t('compare.menuLink'),
        to: '/compare',
        keywords: ['сравнение', 'compare', 'solishtirish'],
        icon: 'compare',
      },
      {
        id: 'page:trade-storage',
        group: 'pages',
        title: t('trade.modeStorage'),
        subtitle: tradeTitle,
        to: '/trade?mode=storage',
        keywords: ['склад', 'продать со склада', 'storage', 'ombor'],
        icon: 'trade',
      },
      {
        id: 'page:trade-compare',
        group: 'pages',
        title: t('trade.modeCompare'),
        subtitle: tradeTitle,
        to: '/trade?mode=compare',
        keywords: ['сравнить хабы', 'матрица', 'compare hubs', 'hablarni solishtirish'],
        icon: 'trade',
      },
      {
        id: 'page:trade-deals',
        group: 'pages',
        title: t('trade.modeDeals'),
        subtitle: tradeTitle,
        to: '/trade?mode=deals',
        keywords: ['сделки', 'перепродажа', 'дешевле', 'deals', 'flip', 'savdolar'],
        icon: 'trade',
      },
      {
        id: 'page:trade-orders',
        group: 'pages',
        title: t('trade.modeOrders'),
        subtitle: tradeTitle,
        to: '/trade?mode=orders',
        keywords: ['мои ордера', 'ордера', 'orders', 'orderlar'],
        icon: 'trade',
      },
      {
        id: 'page:trade-history',
        group: 'pages',
        title: t('trade.modeHistory'),
        subtitle: tradeTitle,
        to: '/trade?mode=history',
        keywords: ['история сделок', 'сделки', 'учёт', 'покупки', 'продажи', 'history', 'hisob', 'oldi-sotdi', 'bitimlar'],
        icon: 'history',
      },
      {
        id: 'page:notifications',
        group: 'pages',
        title: t('notificationsPage.title'),
        to: '/notifications',
        keywords: ['уведомления', 'telegram', 'оповещения', 'notifications', 'bildirishnomalar', 'xabarlar'],
        icon: 'bell',
      },
      {
        id: 'page:profit-cross',
        group: 'pages',
        title: t('command.pageCrossHub'),
        subtitle: profitTitle,
        to: '/profit?cross=1',
        keywords: ['из разных хабов', 'cross hub', 'turli hablardan', 'прибыль'],
        icon: 'profit',
      },
    )

    if (isAdmin) {
      out.push(
        {
          id: 'admin:stats',
          group: 'pages',
          title: t('adminStats.menuLink'),
          subtitle: adminSubtitle,
          to: '/admin/stats',
          keywords: ['статистика', 'админ', 'stats', 'admin'],
          icon: 'adminStats',
        },
        {
          id: 'admin:users',
          group: 'pages',
          title: t('admin.users'),
          subtitle: adminSubtitle,
          to: '/admin/users',
          keywords: ['пользователи', 'users', 'foydalanuvchilar', 'admin'],
          icon: 'adminUsers',
        },
        {
          id: 'admin:items',
          group: 'pages',
          title: t('itemCreate.menuLink'),
          subtitle: adminSubtitle,
          to: '/admin/items',
          keywords: ['добавить предмет', 'предметы', 'items', 'admin'],
          icon: 'adminItems',
        },
        {
          id: 'admin:categories',
          group: 'pages',
          title: t('admin.categories'),
          subtitle: adminSubtitle,
          to: '/admin/categories',
          keywords: ['категории', 'categories', 'admin'],
          icon: 'adminCategories',
        },
        {
          id: 'admin:portage',
          group: 'pages',
          title: t('admin.portage'),
          subtitle: adminSubtitle,
          to: '/admin/portage',
          keywords: ['экспорт', 'импорт', 'portage', 'admin'],
          icon: 'adminPortage',
        },
        {
          id: 'admin:versions',
          group: 'pages',
          title: t('gameVersion.manage'),
          subtitle: adminSubtitle,
          to: '/admin/game-versions',
          keywords: ['версии', 'versions', 'admin'],
          icon: 'adminVersions',
        },
        {
          id: 'admin:audit',
          group: 'pages',
          title: t('audit.menuLink'),
          subtitle: adminSubtitle,
          to: '/admin/audit',
          keywords: ['аудит', 'журнал', 'audit', 'admin'],
          icon: 'adminAudit',
        },
      )
    }

    if (isSuperAdmin) {
      out.push(
        {
          id: 'admin:access-requests',
          group: 'pages',
          title: t('accessRequest.menuLink'),
          subtitle: adminSubtitle,
          to: '/admin/access-requests',
          keywords: ['заявки', 'доступ', 'access', 'admin'],
          icon: 'adminAccess',
        },
        {
          id: 'admin:chat',
          group: 'pages',
          title: t('chatAdmin.menuLink'),
          subtitle: adminSubtitle,
          to: '/admin/chat',
          keywords: ['чат', 'модерация', 'chat', 'admin'],
          icon: 'adminChat',
        },
        {
          id: 'admin:backup',
          group: 'pages',
          title: t('backup.menuLink'),
          subtitle: adminSubtitle,
          to: '/admin/backup',
          keywords: ['бэкап', 'резервная копия', 'backup', 'admin'],
          icon: 'adminBackup',
        },
      )
    }

    // 2. Itemlar
    const catByCode = new Map((categories ?? []).map((c) => [c.code, c]))
    const marketBtnLabel = t('command.openMarket')
    for (const item of items ?? []) {
      const cat = catByCode.get(item.categoryCode)
      const catName = cat ? getField(cat, 'name') : getField(item, 'categoryName')
      const code = item.gameCode ?? ''
      out.push({
        id: `item:${item.id}`,
        group: 'items',
        title: getField(item, 'name'),
        subtitle: catName || undefined,
        to: `/items/${item.id}`,
        secondaryTo: code ? `/market?item=${encodeURIComponent(code)}` : undefined,
        secondaryLabel: code ? marketBtnLabel : undefined,
        keywords: [
          item.name,
          item.nameUz,
          item.nameUzCyr,
          item.nameEn,
          code,
          code ? humanizeCode(code) : '',
          catName,
        ].filter(Boolean),
        imageUrl: item.imageUrl,
        color: cat?.color || DEFAULT_CATEGORY_COLOR,
      })
    }

    // 3. Bozor hablari
    for (const b of bases ?? []) {
      const label = hubLabel(b)
      const ts = laterIso(b.lastSeenAt, b.lastCapturedAt)
      out.push({
        id: `hub:${b.id}`,
        group: 'hubs',
        title: label,
        subtitle: ts ? relativeTime(ts, locale) : undefined,
        to: `/market?base=${encodeURIComponent(b.id)}`,
        keywords: [b.id, b.name ?? '', label, 'хаб', 'hub', 'маркет', 'market', 'bozor'],
        icon: 'hub',
      })
    }

    // 4. Faol kontraktlar
    for (const c of gameContracts?.active ?? []) {
      const { templateName, projectName, company } = c.stage
      out.push({
        id: `contract:g:${c.instanceId}`,
        group: 'contracts',
        title: getField(templateName, 'name'),
        subtitle: `${company} · ${getField(projectName, 'name')}`,
        to: '/contracts',
        keywords: [company, ...Object.values(templateName), ...Object.values(projectName), 'контракт', 'contract', 'kontrakt'],
        icon: 'contracts',
      })
    }
    for (const c of contracts ?? []) {
      if (c.completed) continue
      const subtitle = [c.corporation, c.project, c.referenceCode].filter(Boolean).join(' · ') || undefined
      out.push({
        id: `contract:${c.id}`,
        group: 'contracts',
        title: c.title,
        subtitle,
        to: '/contracts',
        keywords: [
          c.title,
          c.corporation ?? '',
          c.project ?? '',
          c.referenceCode ?? '',
          'контракт',
          'contract',
          'kontrakt',
        ].filter(Boolean),
        icon: 'contracts',
      })
    }

    // 5. Yo'ldoshlar (o'quv zonasidan tashqari)
    for (const s of SATELLITES) {
      if (s.id === 'nz2') continue
      const minerals = [...s.minerals, ...s.rare]
      out.push({
        id: `sat:${s.id}`,
        group: 'satellites',
        title: satelliteName(s, lang),
        subtitle: minerals.map(itemName).slice(0, 5).join(', ') || undefined,
        badge: s.pvp ? 'PvP' : undefined,
        to: `/map?sat=${encodeURIComponent(s.id)}`,
        state: { mapFocus: satelliteBounds(s) },
        keywords: [
          s.id,
          s.nameRu,
          s.nameEn,
          ...s.minerals,
          ...s.rare,
          ...minerals.map(humanizeCode),
          // sayt tilidagi nom bilan ham topilsin ("медная руда" → Гималия)
          ...minerals.map(itemName),
          s.pvp ? 'pvp' : '',
          'спутник',
          'satellite',
          'yo\'ldosh',
        ].filter(Boolean),
        icon: 'satellite',
      })
    }

    // 6. Botlar
    for (const b of botsData?.bots ?? []) {
      const pos = botPosition(b)
      const sat = pos ? satelliteAtCell(pos[0], pos[1]) : null
      const subtitle = [sat ? satelliteName(sat, lang) : null, pos ? formatCoord(pos[0], pos[1]) : null]
        .filter(Boolean)
        .join(' · ') || undefined
      out.push({
        id: `bot:${b.id}`,
        group: 'bots',
        title: botLabel(b),
        subtitle,
        to: pos ? `/map?x=${Math.round(pos[0])}&y=${Math.round(pos[1])}&z=6` : '/map',
        state: pos ? { mapFocus: botFocus(pos) } : undefined,
        keywords: [
          b.id,
          b.name ?? '',
          botLabel(b),
          sat?.nameRu ?? '',
          sat?.nameEn ?? '',
          b.telemetry?.baseName ?? '',
          'бот',
          'bot',
        ].filter(Boolean),
        icon: 'bot',
      })
    }

    return out
  }, [open, t, isAdmin, isSuperAdmin, items, categories, bases, contracts, gameContracts, botsData, getField, itemName, lang, locale])

  const groups = useMemo(
    () => (open ? searchCommands(entries, query, recentIds) : []),
    [open, entries, query, recentIds],
  )

  const flatItems = useMemo(
    () => groups.flatMap((g) => g.items.map((entry) => ({
      key: `${g.group}:${entry.id}`,
      group: g.group,
      entry,
    }))),
    [groups],
  )

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (flatItems.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0)
      return
    }
    if (activeIndex >= flatItems.length) {
      setActiveIndex(flatItems.length - 1)
    }
  }, [flatItems.length, activeIndex])

  useEffect(() => {
    const active = flatItems[activeIndex]
    if (!active) return
    const el = itemRefs.current.get(active.key)
    el?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex, flatItems])

  const selectEntry = useCallback((entry: CommandEntry, secondary = false) => {
    recordRecentCommandId(entry.id)
    onOpenChange(false)
    if (secondary && entry.secondaryTo) {
      navigate(entry.secondaryTo)
      return
    }
    navigate(entry.to, entry.state ? { state: entry.state } : undefined)
  }, [navigate, onOpenChange])

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onOpenChange(false)
      return
    }
    if (e.key === 'ArrowDown' && flatItems.length > 0) {
      e.preventDefault()
      setActiveIndex((i) => (i + 1) % flatItems.length)
      return
    }
    if (e.key === 'ArrowUp' && flatItems.length > 0) {
      e.preventDefault()
      setActiveIndex((i) => (i - 1 + flatItems.length) % flatItems.length)
      return
    }
    if (e.key === 'Enter' && flatItems[activeIndex]) {
      e.preventDefault()
      selectEntry(flatItems[activeIndex].entry, e.shiftKey)
    }
  }

  if (!open) return null

  const groupLabel = (g: CommandGroup) => t(`command.group.${g}`)

  let flatCursor = 0

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/65 backdrop-blur-[2px] pt-[10vh] px-3"
      onClick={() => onOpenChange(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          onOpenChange(false)
        }
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('command.trigger')}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-dark-card border border-dark-gold/30 rounded-xl
          shadow-[0_22px_60px_rgba(0,0,0,0.75),0_0_32px_rgba(200,160,80,0.12)] overflow-hidden"
      >
        {/* HUD yuqori gold chizig'i */}
        <span className="block h-0.5 bg-gradient-to-r from-transparent via-dark-gold/70 to-transparent" />

        {/* Qidiruv satri */}
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-dark-border">
          <Search size={16} className="text-dark-gold shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('command.placeholder')}
            aria-label={t('command.placeholder')}
            className="flex-1 bg-transparent text-sm text-skin-base placeholder:text-skin-dark
              focus:outline-none min-w-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                inputRef.current?.focus()
              }}
              aria-label={t('command.clear')}
              className="p-1 rounded text-skin-muted hover:text-skin-base hover:bg-dark-hover transition-colors"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded bg-dark-bg border border-dark-border text-skin-muted">
            Esc
          </kbd>
        </div>

        {/* Natijalar ro'yxati */}
        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-2">
          {flatItems.length === 0 ? (
            <div className="py-10 px-4 text-center">
              <p className="text-sm text-skin-muted">{t('command.empty')}</p>
              <p className="text-xs text-skin-dark mt-1">{t('command.emptyHint')}</p>
            </div>
          ) : (
            groups.map((g) => (
              <div key={g.group}>
                <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-skin-muted">
                  {groupLabel(g.group)}
                </div>
                <div className="space-y-0.5">
                  {g.items.map((entry) => {
                    const idx = flatCursor++
                    const key = `${g.group}:${entry.id}`
                    const isActive = idx === activeIndex
                    return (
                      <button
                        key={key}
                        ref={(el) => {
                          if (el) itemRefs.current.set(key, el)
                          else itemRefs.current.delete(key)
                        }}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectEntry(entry)}
                        className={`w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors border-l-2 ${
                          isActive
                            ? 'bg-dark-gold/15 border-dark-gold text-skin-base'
                            : 'border-transparent text-skin-base/90 hover:bg-dark-hover/60'
                        }`}
                      >
                        <EntryIcon entry={entry} isRecent={g.group === 'recent'} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm truncate">{entry.title}</span>
                            {entry.badge && (
                              <span className="text-[10px] px-1.5 py-px rounded bg-red-500/20 text-red-300 border border-red-500/30 shrink-0">
                                {entry.badge}
                              </span>
                            )}
                          </div>
                          {entry.subtitle && (
                            <p className="text-[11px] text-skin-muted truncate">{entry.subtitle}</p>
                          )}
                        </div>
                        {entry.secondaryTo && entry.secondaryLabel && (
                          <span
                            role="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.stopPropagation()
                              selectEntry(entry, true)
                            }}
                            title={entry.secondaryLabel}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md
                              bg-dark-bg border border-dark-border text-dark-gold
                              hover:bg-dark-gold/15 hover:border-dark-gold/40 transition-colors shrink-0"
                          >
                            <CandlestickChart size={12} />
                            <span className="hidden sm:inline">{entry.secondaryLabel}</span>
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pastki klaviatura ko'rsatmalari */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3.5 py-2 border-t border-dark-border bg-dark-bg/50 text-[11px] text-skin-muted">
          <span className="flex items-center gap-1">
            <kbd className="px-1 py-px rounded bg-dark-card border border-dark-border text-[10px]">↑↓</kbd>
            {t('command.hint.navigate')}
          </span>
          <span className="flex items-center gap-1">
            <kbd className="px-1 py-px rounded bg-dark-card border border-dark-border text-[10px]">Enter</kbd>
            {t('command.hint.open')}
          </span>
          <span className="flex items-center gap-1">
            <kbd className="px-1 py-px rounded bg-dark-card border border-dark-border text-[10px]">Shift+Enter</kbd>
            {t('command.hint.market')}
          </span>
          <span className="ml-auto flex items-center gap-1">
            <kbd className="px-1 py-px rounded bg-dark-card border border-dark-border text-[10px]">Esc</kbd>
            {t('command.hint.close')}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  )
}

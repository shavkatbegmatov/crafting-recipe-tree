import {
  Boxes, Menu, LogIn, UserPlus, Calculator, Wand2, Star, Package, GitCompare, ClipboardList, CandlestickChart, Coins, Route,
  Map as MapIcon, Search, type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import UserDropdown from './UserDropdown'
import NotificationBell from './NotificationBell'
import GameVersionSelector from './GameVersionSelector'
import LanguageSelector from './LanguageSelector'

interface Props {
  onToggleSidebar: () => void
  onOpenSearch?: () => void
}

interface NavLink {
  to: string
  icon: LucideIcon
  label: string
  /** Faqat tizimga kirganlarga */
  auth?: boolean
}

const NAV_LINKS: NavLink[] = [
  { to: '/calculator', icon: Calculator, label: 'calculator.menuLink', auth: true },
  { to: '/craftable', icon: Wand2, label: 'craftable.menuLink', auth: true },
  { to: '/favorites', icon: Star, label: 'favorites.menuLink', auth: true },
  { to: '/inventory', icon: Package, label: 'inventory.menuLink', auth: true },
  { to: '/contracts', icon: ClipboardList, label: 'contracts.menuLink', auth: true },
  { to: '/market', icon: CandlestickChart, label: 'market.menuLink', auth: true },
  { to: '/profit', icon: Coins, label: 'profit.menuLink', auth: true },
  { to: '/trade', icon: Route, label: 'trade.menuLink', auth: true },
  { to: '/map', icon: MapIcon, label: 'map.menuLink', auth: true },
  { to: '/compare', icon: GitCompare, label: 'compare.menuLink' },
]

/**
 * Ixchamlik darajalari — header sig'maguncha shu tartibda yashiriladi: avval kichik sarlavha, keyin
 * qidiruv yozuvi va "Ctrl K", foydalanuvchi ismi (avatar qoladi), so'ng nav havolalarining yozuvlari
 * oxiridan boshlab bittadan (ikonka va tooltip qoladi).
 */
const FIT_SUBTITLE = 1
const FIT_SEARCH_LABEL = 2
const FIT_USER_NAME = 3

/**
 * Header sig'ishi uchun kerakli ixchamlik darajasi (0 — hammasi ko'rinadi). Yozuvlar uzunligi tilga,
 * ismga va shriftga bog'liq, shuning uchun breakpoint emas: nav o'lchanadi va sig'masa keyingi daraja
 * olinadi. Qadamlar useLayoutEffect ichida — oraliq holatlar ekranga chiqmaydi. Eng ixcham holatda
 * ham sig'masa, nav o'zi gorizontal suriladi — sahifa emas.
 *
 * Telefonda (640 px dan tor) o'ng guruh va logotip yolg'iz o'zi ekrandan keng, shuning uchun u yerda
 * breakpoint bilan: logotip yozuvi yashiriladi, o'yin versiyasi va til tanlovi profil menyusiga o'tadi
 * (UserDropdown, faqat telefonda ko'rinadigan bo'lim).
 */
function useFitLevel(
  navRef: RefObject<HTMLElement>,
  observed: RefObject<HTMLElement>[],
  maxLevel: number,
  resetKey: string,
) {
  const [fit, setFit] = useState({ level: 0, pass: 0 })
  const refit = useCallback(() => setFit((f) => ({ level: 0, pass: f.pass + 1 })), [])

  // Til yoki foydalanuvchi almashsa — yozuvlar boshqa, qaytadan o'lchaymiz
  useLayoutEffect(refit, [resetKey, refit])

  useLayoutEffect(() => {
    const nav = navRef.current
    if (nav && fit.level < maxLevel && nav.scrollWidth > nav.clientWidth) {
      setFit((f) => ({ ...f, level: f.level + 1 }))
    }
  })

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    // Oyna kengligi yoki o'ng guruh (ism, versiya) o'zgarsa
    const observer = new ResizeObserver(refit)
    for (const ref of observed) if (ref.current) observer.observe(ref.current)
    // Logotip shrifti keyinroq yuklanadi va kengligi o'zgaradi
    void document.fonts?.ready.then(refit)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ref'lar o'zgarmaydi
  }, [refit])

  return fit.level
}

export default function Header({ onToggleSidebar, onOpenSearch }: Props) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const headerRef = useRef<HTMLElement>(null)
  const navRef = useRef<HTMLElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  const links = NAV_LINKS.filter((link) => user || !link.auth)
  const fit = useFitLevel(
    navRef,
    [headerRef, rightRef],
    FIT_USER_NAME + links.length,
    `${i18n.language}|${user?.username ?? ''}`,
  )
  // Shuncha havolaning yozuvi (oxiridan) yashiriladi
  const iconOnlyLinks = Math.max(0, fit - FIT_USER_NAME)

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-[45] h-14 bg-dark-card border-b border-dark-border shadow-[0_2px_12px_rgba(0,0,0,0.45)] flex items-center px-4 gap-3 shrink-0"
    >
      {user && (
        <button
          onClick={onToggleSidebar}
          aria-label={t('sidebar.elements')}
          className="lg:hidden shrink-0 text-skin-muted hover:text-skin-base transition-colors"
        >
          <Menu size={20} />
        </button>
      )}
      <Link to="/" className="flex items-center gap-2 group shrink-0">
        <Boxes
          size={22}
          className="text-dark-gold drop-shadow-[0_0_8px_rgba(200,160,80,0.5)] group-hover:drop-shadow-[0_0_12px_rgba(200,160,80,0.8)] transition-[filter] duration-300"
        />
        {/* Telefonda faqat ikonka — sarlavha tugmalarga joy beradi */}
        <span className="hidden sm:inline font-display text-lg tracking-wide text-gold-gradient whitespace-nowrap">
          {t('app.title')}
        </span>
      </Link>
      {fit < FIT_SUBTITLE && (
        <span className="text-xs text-skin-muted ml-2 shrink-0 whitespace-nowrap hidden sm:inline">{t('app.subtitle')}</span>
      )}

      <nav ref={navRef} className="flex items-center gap-3 min-w-0 overflow-x-auto scrollbar-none p-1">
        {links.map(({ to, icon: Icon, label }, index) => {
          const iconOnly = index >= links.length - iconOnlyLinks
          return (
            <Link
              key={to}
              to={to}
              title={iconOnly ? t(label) : undefined}
              aria-label={iconOnly ? t(label) : undefined}
              className="flex items-center gap-1 shrink-0 whitespace-nowrap text-xs px-2 py-1 rounded text-skin-muted
                hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
            >
              <Icon size={14} />
              {!iconOnly && <span>{t(label)}</span>}
            </Link>
          )
        })}
      </nav>

      <div ref={rightRef} className="ml-auto flex items-center gap-2 shrink-0">
        {/* Global tezkor qidiruv tugmasi */}
        {user && onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            title={t('command.openHint')}
            aria-label={t('command.trigger')}
            className="flex items-center gap-1.5 text-xs px-2 py-1 rounded-lg border border-dark-border
              bg-dark-bg/60 text-skin-muted hover:text-dark-gold hover:border-dark-gold/40 transition-colors"
          >
            <Search size={13} />
            {fit < FIT_SEARCH_LABEL && (
              <>
                <span className="whitespace-nowrap">{t('command.trigger')}</span>
                <kbd className="hidden md:inline whitespace-nowrap text-[10px] px-1 py-px rounded bg-dark-card border border-dark-border text-skin-dark">
                  Ctrl K
                </kbd>
              </>
            )}
          </button>
        )}

        {/* Game version selector — only when authenticated, since it gates recipe data.
            Telefonda versiya va til profil menyusida (UserDropdown) — header'ga sig'maydi. */}
        {user && (
          <div className="hidden sm:block">
            <GameVersionSelector />
          </div>
        )}

        {/* Tizimga kirmaganda profil menyusi yo'q — til tanlovi telefonda ham shu yerda */}
        <div className={user ? 'hidden sm:block' : undefined}>
          <LanguageSelector />
        </div>

        {/* Bildirishnomalar — faqat tizimga kirgan foydalanuvchiga */}
        {user && <NotificationBell />}

        {/* Auth */}
        <div className="border-l border-dark-border pl-2">
          {user ? (
            <UserDropdown compact={fit >= FIT_USER_NAME} />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="flex items-center gap-1 text-xs text-skin-muted hover:text-dark-gold transition-colors whitespace-nowrap"
              >
                <LogIn size={13} />
                {t('auth.login')}
              </Link>
              <Link
                to="/register"
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg whitespace-nowrap
                  bg-dark-gold/15 text-dark-gold border border-dark-gold/30
                  hover:bg-dark-gold/25 transition-colors"
              >
                <UserPlus size={12} />
                <span className="hidden sm:inline">{t('auth.register')}</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

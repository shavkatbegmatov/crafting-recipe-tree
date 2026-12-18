import {
  Boxes, Menu, LogIn, UserPlus, Calculator, Wand2, Star, Package, GitCompare, ClipboardList, CandlestickChart, Coins, Route,
  Map as MapIcon, Search,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../contexts/AuthContext'
import { LANGUAGES, switchLanguage } from '../../i18n'
import UserDropdown from './UserDropdown'
import NotificationBell from './NotificationBell'
import GameVersionSelector from './GameVersionSelector'

interface Props {
  onToggleSidebar: () => void
  onOpenSearch?: () => void
}

export default function Header({ onToggleSidebar, onOpenSearch }: Props) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()

  return (
    <header className="sticky top-0 z-[45] h-14 bg-dark-card border-b border-dark-border shadow-[0_2px_12px_rgba(0,0,0,0.45)] flex items-center px-4 gap-3 shrink-0">
      {user && (
        <button
          onClick={onToggleSidebar}
          aria-label={t('sidebar.elements')}
          className="lg:hidden text-skin-muted hover:text-skin-base transition-colors"
        >
          <Menu size={20} />
        </button>
      )}
      <Link to="/" className="flex items-center gap-2 group">
        <Boxes
          size={22}
          className="text-dark-gold drop-shadow-[0_0_8px_rgba(200,160,80,0.5)] group-hover:drop-shadow-[0_0_12px_rgba(200,160,80,0.8)] transition-[filter] duration-300"
        />
        <span className="font-display text-lg tracking-wide text-gold-gradient">{t('app.title')}</span>
      </Link>
      <span className="text-xs text-skin-muted ml-2 hidden sm:inline">{t('app.subtitle')}</span>

      {user && (
        <Link
          to="/calculator"
          className="flex items-center gap-1 text-xs px-2 py-1 ml-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <Calculator size={14} />
          <span className="hidden sm:inline">{t('calculator.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/craftable"
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <Wand2 size={14} />
          <span className="hidden sm:inline">{t('craftable.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/favorites"
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <Star size={14} />
          <span className="hidden sm:inline">{t('favorites.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/inventory"
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <Package size={14} />
          <span className="hidden sm:inline">{t('inventory.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/contracts"
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <ClipboardList size={14} />
          <span className="hidden sm:inline">{t('contracts.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/market"
          title={t('market.menuLink')}
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <CandlestickChart size={14} />
          {/* header to'lib qolmasin — yozuv faqat keng ekranda */}
          <span className="hidden 2xl:inline">{t('market.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/profit"
          title={t('profit.menuLink')}
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <Coins size={14} />
          {/* header to'lib qolmasin — yozuv faqat keng ekranda */}
          <span className="hidden 2xl:inline">{t('profit.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/trade"
          title={t('trade.menuLink')}
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <Route size={14} />
          {/* header to'lib qolmasin — yozuv faqat keng ekranda */}
          <span className="hidden 2xl:inline">{t('trade.menuLink')}</span>
        </Link>
      )}

      {user && (
        <Link
          to="/map"
          title={t('map.menuLink')}
          className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
            hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
        >
          <MapIcon size={14} />
          {/* header to'lib qolmasin — yozuv faqat keng ekranda */}
          <span className="hidden 2xl:inline">{t('map.menuLink')}</span>
        </Link>
      )}

      <Link
        to="/compare"
        className="flex items-center gap-1 text-xs px-2 py-1 rounded text-skin-muted
          hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
      >
        <GitCompare size={14} />
        <span className="hidden sm:inline">{t('compare.menuLink')}</span>
      </Link>

      <div className="ml-auto flex items-center gap-2">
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
            <span className="hidden xl:inline">{t('command.trigger')}</span>
            <kbd className="hidden md:inline text-[10px] px-1 py-px rounded bg-dark-card border border-dark-border text-skin-dark">
              Ctrl K
            </kbd>
          </button>
        )}

        {/* Game version selector — only when authenticated, since it gates recipe data */}
        {user && <GameVersionSelector />}

        {/* Language switcher */}
        <div className="flex items-center gap-1">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              onClick={() => void switchLanguage(lang.code)}
              className={`text-xs px-2 py-1 rounded transition-colors ${
                i18n.language === lang.code
                  ? 'bg-dark-gold/20 text-dark-gold border border-dark-gold/40'
                  : 'text-skin-muted hover:text-skin-base border border-transparent'
              }`}
              title={lang.name}
            >
              {lang.label}
            </button>
          ))}
        </div>

        {/* Bildirishnomalar — faqat tizimga kirgan foydalanuvchiga */}
        {user && <NotificationBell />}

        {/* Auth */}
        <div className="border-l border-dark-border pl-2">
          {user ? (
            <UserDropdown />
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="flex items-center gap-1 text-xs text-skin-muted hover:text-dark-gold transition-colors"
              >
                <LogIn size={13} />
                {t('auth.login')}
              </Link>
              <Link
                to="/register"
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg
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

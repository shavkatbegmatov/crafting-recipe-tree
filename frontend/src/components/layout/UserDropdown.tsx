import { useState, useRef, useEffect, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { m } from 'framer-motion'
import {
  ChevronDown,
  Copy,
  Check,
  LogOut,
  Shield,
  Users,
  Pencil,
  X,
  Save,
  Lock,
  Calendar,
  Link2,
  User,
  Settings,
  Loader2,
  Package,
  ShieldQuestion,
  ScrollText,
  MessageCircle,
  BarChart3,
  Tag as TagIcon,
  LayoutGrid,
  AlignCenter,
  StretchHorizontal,
  Database,
  Plus,
  Bell,
  Languages,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useGameVersion } from '../../contexts/GameVersionContext'
import { useGameVersions } from '../../hooks/useGameVersions'
import { LANGUAGES, switchLanguage } from '../../i18n'
import type { LayoutWidth } from '../../api/auth'
import RequestAdminAccess from './RequestAdminAccess'
import TelegramSection from './TelegramSection'
import { usePendingRequestsCount } from '../../hooks/useAccessRequests'

/* ─── Avatar ─── */

function UserAvatar({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const initials = name
    .split(/[\s_]+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return (
    <div
      className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0
        ${isAdmin ? 'bg-dark-gold/25 text-dark-gold ring-1 ring-dark-gold/40' : 'bg-dark-hover text-skin-base ring-1 ring-dark-border'}`}
    >
      {initials}
    </div>
  )
}

/* ─── Section divider ─── */

function Divider() {
  return <div className="h-px bg-dark-border mx-3 my-1.5" />
}

/* ─── Til va o'yin versiyasi (faqat telefonda) ─── */

/**
 * Telefonda (640 px dan tor) header'ga sig'maydigan LanguageSelector va GameVersionSelector o'rniga.
 * Kengroq ekranda bo'lim yashirin — tanlovlar header'da.
 */
function PhoneSettings() {
  const { t, i18n } = useTranslation()
  const { selectedVersion, setSelectedVersion } = useGameVersion()
  const { data: versions } = useGameVersions()
  const language = i18n.resolvedLanguage ?? i18n.language
  const currentVersion = versions?.find((v) => v.isCurrent)?.version

  const segmentCls = (active: boolean) =>
    `flex-1 text-[11px] py-1.5 rounded-lg border transition-colors ${
      active
        ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
        : 'bg-dark-bg text-skin-muted border-dark-border hover:text-skin-base'
    }`

  return (
    <div className="sm:hidden">
      <div className="px-4 py-2.5">
        <span className="flex items-center gap-1 text-[10px] font-medium text-skin-muted uppercase tracking-wider mb-2">
          <Languages className="w-3 h-3" />
          {t('app.language')}
        </span>
        <div className="flex items-center gap-1.5">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              title={lang.name}
              aria-label={lang.name}
              aria-pressed={lang.code === language}
              onClick={() => void switchLanguage(lang.code)}
              className={segmentCls(lang.code === language)}
            >
              {lang.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 py-2.5">
        <label
          htmlFor="phone-game-version"
          className="flex items-center gap-1 text-[10px] font-medium text-skin-muted uppercase tracking-wider mb-2"
        >
          <TagIcon className="w-3 h-3" />
          {t('gameVersion.title')}
        </label>
        <select
          id="phone-game-version"
          value={selectedVersion ?? ''}
          onChange={(e) => setSelectedVersion(e.target.value || null)}
          className="w-full bg-dark-bg border border-dark-border rounded-lg px-2.5 py-1.5 text-xs text-skin-base
            focus:outline-none focus:border-dark-gold/40 transition-colors"
        >
          <option value="">
            {t('gameVersion.followCurrent')}
            {currentVersion ? ` (${currentVersion})` : ''}
          </option>
          {versions?.map((v) => (
            <option key={v.id} value={v.version}>
              {v.version}
              {v.isCurrent ? ` · ${t('gameVersion.current')}` : ''}
            </option>
          ))}
        </select>
      </div>

      <Divider />
    </div>
  )
}

/* ─── Main component ─── */

/** compact — header'da joy yetmaganda ism yashiriladi, faqat avatar qoladi */
export default function UserDropdown({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  const { user, isAdmin, isSuperAdmin, layoutWidth, logout, updateProfile } = useAuth()
  // Kutilayotgan arizalar soni — faqat super-admin uchun yuklanadi (badge ko'rsatish).
  const { data: pendingRequestsCount } = usePendingRequestsCount(isSuperAdmin)

  const [open, setOpen] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [changingPassword, setChangingPassword] = useState(false)
  const [copied, setCopied] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Edit form state
  const [editDisplayName, setEditDisplayName] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')

  const dropdownRef = useRef<HTMLDivElement>(null)

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false)
        resetEdit()
      }
    }
    if (open) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  // Close on Escape
  useEffect(() => {
    function handleKey(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        resetEdit()
      }
    }
    if (open) document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [open])

  // Ochilganda boshqa menyularga (bildirishnoma, til) "yopil" signalini beramiz
  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent('app:menu-open', { detail: 'user' }))
  }, [open])

  // Boshqa menyu ochilsa bu dropdownni (va edit holatini) yopamiz
  useEffect(() => {
    function onOtherOpen(e: Event) {
      if ((e as CustomEvent).detail !== 'user') {
        setOpen(false)
        resetEdit()
      }
    }
    window.addEventListener('app:menu-open', onOtherOpen)
    return () => window.removeEventListener('app:menu-open', onOtherOpen)
  }, [])

  if (!user) return null

  const displayName = user.displayName || user.username
  const referralLink = `${window.location.origin}/register?ref=${user.referralCode}`

  function resetEdit() {
    setEditMode(false)
    setChangingPassword(false)
    setSaveError(null)
    setCurrentPassword('')
    setNewPassword('')
  }

  function startEdit() {
    setEditDisplayName(user?.displayName || '')
    setEditMode(true)
    setSaveError(null)
  }

  async function handleSave() {
    setSaving(true)
    setSaveError(null)
    try {
      await updateProfile({
        displayName: editDisplayName,
        ...(changingPassword && newPassword
          ? { currentPassword, newPassword }
          : {}),
      })
      resetEdit()
    } catch (err: any) {
      const code = err?.response?.data?.error || err?.message || 'Error'
      setSaveError(
        code === 'WRONG_PASSWORD' ? t('profile.wrongPassword') : code
      )
    } finally {
      setSaving(false)
    }
  }

  // Layout kengligini darhol DB'ga saqlaydi (hisobga bog'langan, qurilmalararo eslab qoladi).
  async function handleLayoutChange(lw: LayoutWidth) {
    if (lw === layoutWidth) return
    try {
      await updateProfile({ layoutWidth: lw })
    } catch {
      /* xato bo'lsa jimgina o'tkazamiz — keyingi urinishda qayta sinab ko'riladi */
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSave()
    }
  }

  async function copyReferralLink() {
    try {
      await navigator.clipboard.writeText(referralLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback
      const input = document.createElement('input')
      input.value = referralLink
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const memberSince = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null

  return (
    <>
    <div ref={dropdownRef} className="relative">
      {/* Trigger */}
      <button
        onClick={() => {
          setOpen(!open)
          if (open) resetEdit()
        }}
        title={compact ? displayName : undefined}
        className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg transition-all
          ${open
            ? 'bg-dark-hover ring-1 ring-dark-border'
            : 'hover:bg-dark-hover/60'
          }`}
      >
        <UserAvatar name={displayName} isAdmin={isAdmin} />
        {!compact && (
          <span className="hidden sm:inline text-xs text-skin-base max-w-[100px] truncate">
            {displayName}
          </span>
        )}
        <ChevronDown
          className={`w-3 h-3 text-skin-muted transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown panel.
          Ochilish animatsiyali, YOPILISH esa darhol: `exit` + AnimatePresence bo'lsa,
          animatsiya to'xtaganda panel DOM'da qolib ketardi (backdrop bilan bir xil sabab). */}
      {open && (
          <m.div
            key="user-dropdown-panel"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full mt-2 w-72 sm:w-80 max-h-[calc(100dvh-4.5rem)]
              bg-dark-card border border-dark-gold/25 rounded-xl
              shadow-[0_18px_50px_rgba(0,0,0,0.6),0_0_30px_rgba(200,160,80,0.10)] z-[90] overflow-x-hidden overflow-y-auto scrollbar-thin"
          >
            {/* HUD yuqori gold chizig'i */}
            <span className="block h-0.5 bg-gradient-to-r from-transparent via-dark-gold/60 to-transparent" />
            {/* ── Profile header ── */}
            <div className="px-4 pt-4 pb-3">
              {!editMode ? (
                <div className="flex items-start gap-3">
                  <UserAvatar name={displayName} isAdmin={isAdmin} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-skin-base truncate">
                        {displayName}
                      </span>
                      {isAdmin && (
                        <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-dark-gold/15 text-dark-gold border border-dark-gold/25">
                          <Shield className="w-2.5 h-2.5" />
                          Admin
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-skin-muted">@{user.username}</p>
                    {memberSince && (
                      <p className="flex items-center gap-1 text-[10px] text-skin-muted/70 mt-1">
                        <Calendar className="w-2.5 h-2.5" />
                        {t('profile.memberSince', { date: memberSince })}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={startEdit}
                    className="p-1.5 rounded-lg text-skin-muted hover:text-dark-gold hover:bg-dark-hover transition-colors"
                    title={t('profile.editProfile')}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                /* ── Edit mode ── */
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-medium text-dark-gold flex items-center gap-1">
                      <Settings className="w-3 h-3" />
                      {t('profile.editProfile')}
                    </span>
                    <button
                      onClick={resetEdit}
                      className="p-1 rounded text-skin-muted hover:text-skin-base transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Display name */}
                  <div>
                    <label className="block text-[10px] text-skin-muted mb-1">
                      {t('profile.displayName')}
                    </label>
                    <input
                      type="text"
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      onKeyDown={handleKeyDown}
                      maxLength={50}
                      placeholder={user.username}
                      className="w-full bg-dark-bg border border-dark-border rounded-lg px-2.5 py-1.5
                        text-xs text-skin-base placeholder:text-skin-muted/40
                        focus:outline-none focus:border-dark-gold/40 transition-colors"
                      autoFocus
                    />
                  </div>

                  {/* Password toggle */}
                  {!changingPassword ? (
                    <button
                      onClick={() => setChangingPassword(true)}
                      className="flex items-center gap-1 text-[10px] text-skin-muted hover:text-dark-gold transition-colors"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      {t('profile.changePassword')}
                    </button>
                  ) : (
                    <div className="space-y-2 pt-0.5">
                      <div>
                        <label className="block text-[10px] text-skin-muted mb-1">
                          {t('profile.currentPassword')}
                        </label>
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          onKeyDown={handleKeyDown}
                          className="w-full bg-dark-bg border border-dark-border rounded-lg px-2.5 py-1.5
                            text-xs text-skin-base
                            focus:outline-none focus:border-dark-gold/40 transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-skin-muted mb-1">
                          {t('profile.newPassword')}
                        </label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          onKeyDown={handleKeyDown}
                          className="w-full bg-dark-bg border border-dark-border rounded-lg px-2.5 py-1.5
                            text-xs text-skin-base
                            focus:outline-none focus:border-dark-gold/40 transition-colors"
                        />
                      </div>
                    </div>
                  )}

                  {saveError && (
                    <p className="text-[10px] text-red-400">{saveError}</p>
                  )}

                  {/* Save */}
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium
                      bg-dark-gold/20 text-dark-gold border border-dark-gold/30
                      hover:bg-dark-gold/30 transition-colors disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Save className="w-3 h-3" />
                    )}
                    {t('profile.save')}
                  </button>
                </div>
              )}
            </div>

            <Divider />

            {/* ── Telefonda: header'dan ko'chgan til va o'yin versiyasi ── */}
            <PhoneSettings />

            {/* ── Referral section ── */}
            <div className="px-4 py-2.5">
              <div className="flex items-center justify-between mb-2">
                <span className="flex items-center gap-1 text-[10px] font-medium text-skin-muted uppercase tracking-wider">
                  <Link2 className="w-3 h-3" />
                  {t('profile.referral')}
                </span>
                {user.referralCount != null && user.referralCount > 0 && (
                  <span className="flex items-center gap-1 text-[10px] text-dark-gold">
                    <Users className="w-3 h-3" />
                    {user.referralCount}
                  </span>
                )}
              </div>

              {/* Referral link copy */}
              <button
                onClick={copyReferralLink}
                className="w-full flex items-center gap-2 bg-dark-bg border border-dark-border rounded-lg px-3 py-2
                  hover:border-dark-gold/30 transition-colors group"
              >
                <code className="flex-1 text-[11px] text-skin-base font-mono truncate text-left">
                  {user.referralCode}
                </code>
                {copied ? (
                  <span className="flex items-center gap-1 text-[10px] text-green-400 shrink-0">
                    <Check className="w-3 h-3" />
                    {t('profile.copied')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-[10px] text-skin-muted group-hover:text-dark-gold shrink-0 transition-colors">
                    <Copy className="w-3 h-3" />
                    {t('profile.copyLink')}
                  </span>
                )}
              </button>
            </div>

            <Divider />

            {/* ── Layout width ── */}
            <div className="px-4 py-2.5">
              <span className="flex items-center gap-1 text-[10px] font-medium text-skin-muted uppercase tracking-wider mb-2">
                <LayoutGrid className="w-3 h-3" />
                {t('settings.layoutWidth')}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleLayoutChange('CENTERED')}
                  className={`flex-1 flex items-center justify-center gap-1.5 text-[11px] py-1.5 rounded-lg border transition-colors ${
                    layoutWidth === 'CENTERED'
                      ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                      : 'bg-dark-bg text-skin-muted border-dark-border hover:text-skin-base'
                  }`}
                >
                  <AlignCenter className="w-3 h-3" />
                  {t('settings.centered')}
                </button>
                <button
                  onClick={() => handleLayoutChange('FULL')}
                  className={`flex-1 flex items-center justify-center gap-1.5 text-[11px] py-1.5 rounded-lg border transition-colors ${
                    layoutWidth === 'FULL'
                      ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                      : 'bg-dark-bg text-skin-muted border-dark-border hover:text-skin-base'
                  }`}
                >
                  <StretchHorizontal className="w-3 h-3" />
                  {t('settings.full')}
                </button>
              </div>
            </div>

            <Divider />

            {/* ── Telegram bildirishnomalari (bot sozlanmagan bo'lsa — ajratgichi bilan yo'q) ── */}
            <TelegramSection />

            {/* ── Admin huquqi so'rash (faqat oddiy foydalanuvchiga ko'rinadi) ── */}
            <RequestAdminAccess />

            {/* ── Actions ── */}
            <div className="px-2 py-1.5">
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                  hover:bg-dark-hover transition-colors"
              >
                <Bell className="w-3.5 h-3.5 text-dark-gold" />
                {t('notificationsPage.title')}
              </Link>
              {isAdmin && (
                <>
                  <Link
                    to="/admin/stats"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-dark-gold" />
                    {t('adminStats.menuLink')}
                  </Link>
                  <Link
                    to="/admin/users"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <Users className="w-3.5 h-3.5 text-dark-gold" />
                    {t('admin.users')}
                  </Link>
                  {isSuperAdmin && (
                    <Link
                      to="/admin/access-requests"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                        hover:bg-dark-hover transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldQuestion className="w-3.5 h-3.5 text-dark-gold" />
                        {t('accessRequest.menuLink')}
                      </span>
                      {pendingRequestsCount != null && pendingRequestsCount > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          {pendingRequestsCount}
                        </span>
                      )}
                    </Link>
                  )}
                  {isSuperAdmin && (
                    <Link
                      to="/admin/chat"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                        hover:bg-dark-hover transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-dark-gold" />
                      {t('chatAdmin.menuLink')}
                    </Link>
                  )}
                  <Link
                    to="/admin/items"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-dark-gold" />
                    {t('itemCreate.menuLink')}
                  </Link>
                  <Link
                    to="/admin/categories"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <Shield className="w-3.5 h-3.5 text-dark-gold" />
                    {t('admin.categories')}
                  </Link>
                  <Link
                    to="/admin/portage"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <Package className="w-3.5 h-3.5 text-dark-gold" />
                    {t('admin.portage')}
                  </Link>
                  <Link
                    to="/admin/game-versions"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <TagIcon className="w-3.5 h-3.5 text-dark-gold" />
                    {t('gameVersion.manage')}
                  </Link>
                  {isSuperAdmin && (
                    <Link
                      to="/admin/backup"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                        hover:bg-dark-hover transition-colors"
                    >
                      <Database className="w-3.5 h-3.5 text-dark-gold" />
                      {t('backup.menuLink')}
                    </Link>
                  )}
                  <Link
                    to="/admin/audit"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-skin-base
                      hover:bg-dark-hover transition-colors"
                  >
                    <ScrollText className="w-3.5 h-3.5 text-dark-gold" />
                    {t('audit.menuLink')}
                  </Link>
                </>
              )}

              <button
                onClick={() => {
                  setOpen(false)
                  logout()
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-red-400/80
                  hover:bg-red-500/10 hover:text-red-400 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t('auth.logout')}
              </button>
            </div>
          </m.div>
        )}
    </div>

      {/* Backdrop — body'ga PORTAL: chat drawer (transform -> stacking context) va boshqa
          qatlamlardan ustun, butun ekranni qoplaydi.

          MUHIM: bu qatlam ATAYLAB framer-motion'siz va DOIM mount qilingan. Ilgari u
          AnimatePresence ichida edi va faqat chiqish animatsiyasi tugagach o'chirilardi.
          Boshqa tabga o'tilganda brauzer requestAnimationFrame'ni to'xtatadi, animatsiya
          tugamaydi, element esa DOM'da qolib ketardi — opacity 0 bo'lsa ham u bosishlarni
          yutaverardi va butun ilova "o'lik" bo'lib qolardi. Endi ko'rinish ham,
          pointer-events ham faqat React holatiga bog'liq. */}
      {createPortal(
        <div
          aria-hidden
          onClick={() => {
            setOpen(false)
            resetEdit()
          }}
          className={`fixed inset-x-0 bottom-0 top-14 z-[42] bg-black/40
            transition-opacity duration-150
            ${open ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        />,
        document.body,
      )}
    </>
  )
}

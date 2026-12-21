import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  AlarmClock, ArrowLeft, AtSign, Bell, BellRing, Bot, Check, CircleDollarSign, ExternalLink, Gem, LogIn,
  Radio, Receipt, ShieldCheck, ShieldQuestion, TrendingDown, TrendingUp, XCircle,
} from 'lucide-react'
import type { NotificationType } from '../api/notifications'
import Chip from '../components/ui/Chip'
import Spinner from '../components/ui/Spinner'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useLocalizedField } from '../hooks/useLanguage'
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
} from '../hooks/useNotifications'
import { intlLocale } from '../utils/market'
import { formatNotificationDetails } from '../utils/notificationDetails'

const ICONS: Record<NotificationType, { Icon: typeof Bell; cls: string }> = {
  ACCESS_REQUEST_SUBMITTED: { Icon: ShieldQuestion, cls: 'text-dark-gold' },
  ACCESS_REQUEST_APPROVED: { Icon: ShieldCheck, cls: 'text-green-400' },
  ACCESS_REQUEST_REJECTED: { Icon: XCircle, cls: 'text-red-400' },
  CHAT_MENTION: { Icon: AtSign, cls: 'text-dark-gold' },
  PRICE_ALERT: { Icon: BellRing, cls: 'text-green-400' },
  ROUTE_ALERT: { Icon: TrendingUp, cls: 'text-green-400' },
  ORDER_UNDERCUT: { Icon: TrendingDown, cls: 'text-amber-400' },
  ORDER_FILLED: { Icon: CircleDollarSign, cls: 'text-emerald-400' },
  WALLET_INCOME: { Icon: CircleDollarSign, cls: 'text-emerald-400' },
  BOT_ALERT: { Icon: Bot, cls: 'text-amber-400' },
  MAP_DEPOSIT_ALERT: { Icon: Gem, cls: 'text-cyan-400' },
  CONTRACT_DEADLINE: { Icon: AlarmClock, cls: 'text-amber-400' },
  RECORDER_ALERT: { Icon: Radio, cls: 'text-amber-400' },
}

type CategoryKey =
  | 'all'
  | 'deals'
  | 'orders'
  | 'prices'
  | 'routes'
  | 'bots'
  | 'deposits'
  | 'contracts'
  | 'recorder'
  | 'chat'

const CATEGORIES: { key: CategoryKey; types?: NotificationType[] }[] = [
  { key: 'all' },
  { key: 'deals', types: ['ORDER_FILLED', 'WALLET_INCOME'] },
  { key: 'orders', types: ['ORDER_UNDERCUT'] },
  { key: 'prices', types: ['PRICE_ALERT'] },
  { key: 'routes', types: ['ROUTE_ALERT'] },
  { key: 'bots', types: ['BOT_ALERT'] },
  { key: 'deposits', types: ['MAP_DEPOSIT_ALERT'] },
  { key: 'contracts', types: ['CONTRACT_DEADLINE'] },
  { key: 'recorder', types: ['RECORDER_ALERT'] },
  { key: 'chat', types: ['CHAT_MENTION'] },
]

const PAGE_SIZE = 25

/**
 * Sayt va Telegram bildirishnomalarining to'liq arxivi (/notifications).
 */
export default function NotificationsPage() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { user } = useAuth()
  const contentWidth = useContentWidth()
  const goBack = useGoBack('/')

  const [category, setCategory] = useState<CategoryKey>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [page, setPage] = useState(0)

  const selectedTypes = CATEGORIES.find((c) => c.key === category)?.types
  const { data, isLoading, isError } = useNotifications(page, PAGE_SIZE, !!user, {
    types: selectedTypes,
    unreadOnly,
  })
  const { data: unreadCount } = useUnreadCount(!!user)
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <Bell size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('notificationsPage.loginRequired')}</p>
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

  const items = data?.content ?? []
  const totalPages = Math.max(1, data?.totalPages ?? 1)
  const unread = unreadCount ?? 0

  return (
    <div className={`space-y-4 ${contentWidth}`}>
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
            <Bell size={18} className="text-dark-gold" />
            {t('notificationsPage.title')}
          </h1>
          <p className="text-xs text-skin-muted mt-1">{t('notificationsPage.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/trade?mode=history"
            className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-dark-bg
              text-skin-muted border border-dark-border hover:text-dark-gold hover:border-dark-gold/40 transition-colors"
          >
            <Receipt size={13} />
            {t('trade.modeHistory')}
          </Link>
          {unread > 0 && (
            <button
              type="button"
              onClick={() => markAll.mutate()}
              disabled={markAll.isPending}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg
                bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
            >
              <Check size={13} />
              {t('notification.markAllRead')} ({unread})
            </button>
          )}
        </div>
      </div>

      {/* Tur va o'qilmagan filtrlar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CATEGORIES.map((c) => (
          <Chip
            key={c.key}
            active={category === c.key}
            onClick={() => {
              setCategory(c.key)
              setPage(0)
            }}
          >
            {t(`notificationsPage.cat_${c.key}`)}
          </Chip>
        ))}
        <span className="mx-1 text-dark-border">|</span>
        <Chip
          active={unreadOnly}
          onClick={() => {
            setUnreadOnly((v) => !v)
            setPage(0)
          }}
        >
          {t('notificationsPage.unreadOnly')}
        </Chip>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-14"><Spinner /></div>
      ) : isError ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : items.length === 0 ? (
        <div className="panel py-12 text-center text-sm text-skin-dark" data-testid="notifications-empty">
          {t('notificationsPage.empty')}
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => {
            const cfg = ICONS[n.type] ?? { Icon: Bell, cls: 'text-skin-muted' }
            const details = formatNotificationDetails(n, t, locale, getField)
            return (
              <div
                key={n.id}
                data-testid="notification-card"
                onClick={() => {
                  if (!n.read) markRead.mutate(n.id)
                }}
                className={`panel p-3.5 transition-colors cursor-pointer ${
                  !n.read ? 'border-dark-gold/40 bg-dark-gold/5' : 'hover:border-dark-border'
                }`}
              >
                <div className="flex items-start gap-3">
                  <cfg.Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.cls}`} />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-skin-base">{details.title}</span>
                      {details.hub && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-dark-bg border border-dark-border text-skin-muted">
                          {details.hub}
                        </span>
                      )}
                      {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-dark-gold" />}
                      <span className="ml-auto text-[11px] text-skin-dark font-mono">
                        {new Date(n.createdAt).toLocaleString(locale)}
                      </span>
                    </div>

                    {details.lines.length > 0 && (
                      <ul className="space-y-0.5 text-xs text-skin-muted">
                        {details.lines.map((line, idx) => (
                          <li key={idx}>• {line}</li>
                        ))}
                      </ul>
                    )}

                    {details.quote && (
                      <blockquote className="text-xs text-skin-muted border-l-2 border-dark-gold/40 pl-2.5 py-0.5 italic">
                        {details.quote}
                      </blockquote>
                    )}

                    {(details.meta || n.link) && (
                      <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px]">
                        {details.meta?.map((m, idx) => (
                          <span key={idx} className="text-dark-gold font-mono">{m}</span>
                        ))}
                        {n.link && (
                          <Link
                            to={n.link}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (!n.read) markRead.mutate(n.id)
                            }}
                            className="ml-auto inline-flex items-center gap-1 text-dark-gold hover:underline"
                          >
                            {t('notificationsPage.openLink')}
                            <ExternalLink size={11} />
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {data && totalPages > 1 && (
        <div className="flex items-center justify-between pt-2 text-xs text-skin-muted">
          <button
            type="button"
            disabled={page <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="px-3 py-1.5 rounded-lg bg-dark-bg border border-dark-border hover:border-dark-gold/40
              disabled:opacity-40 disabled:pointer-events-none"
          >
            {t('notificationsPage.prev')}
          </button>
          <span className="font-mono">
            {page + 1} / {totalPages} ({data.totalElements})
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg bg-dark-bg border border-dark-border hover:border-dark-gold/40
              disabled:opacity-40 disabled:pointer-events-none"
          >
            {t('notificationsPage.next')}
          </button>
        </div>
      )}
    </div>
  )
}

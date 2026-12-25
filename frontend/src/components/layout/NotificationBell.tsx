import { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { m } from 'framer-motion'
import { AlarmClock, Bell, BellRing, Bot, CircleDollarSign, Gem, Radio, ShieldQuestion, ShieldCheck, XCircle, Check, AtSign, TrendingUp, TrendingDown } from 'lucide-react'
import type { TFunction } from 'i18next'
import {
  useNotifications,
  useUnreadCount,
  useMarkNotificationRead,
  useMarkAllNotificationsRead,
  useNotificationSocket,
} from '../../hooks/useNotifications'
import type { AppNotification, NotificationType } from '../../api/notifications'
import { parseBotAlertParams } from '../../api/botWatch'
import { parseContractDeadlineParams } from '../../api/contracts'
import { parseMapDepositAlertParams } from '../../api/map'
import { parseRecorderAlertParams } from '../../api/recorderHealth'
import { parsePriceAlertParams } from '../../api/priceAlerts'
import { parseRouteAlertParams } from '../../api/routeAlerts'
import { parseOrderFilledParams, parseOrderUndercutParams, parseWalletIncomeParams } from '../../api/orderWatch'
import { useLocalizedField } from '../../hooks/useLanguage'
import { formatCoord } from '../../utils/mapBots'
import { SATELLITES, satelliteName } from '../../utils/mapSatellites'
import { formatKg, formatPrice, formatSigned, humanizeCode, intlLocale } from '../../utils/market'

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

/**
 * Bildirishnoma matni. PRICE_ALERT — params'dagi item, shart, narx va hab bilan; ROUTE_ALERT —
 * eng foydali yangi yo'l va qolganlari soni; ORDER_UNDERCUT — o'zib ketilgan birinchi order
 * (sizning va raqib narxi) va qolganlari soni.
 */
export function notificationText(
  n: AppNotification,
  t: TFunction,
  locale: string,
  getField: (obj: unknown, field: string) => string,
): string {
  if (n.type === 'PRICE_ALERT') {
    const p = parsePriceAlertParams(n.params)
    if (!p) return t('notification.priceAlertGeneric')
    return t('notification.type.PRICE_ALERT', {
      item: getField(p, 'name') || humanizeCode(p.code),
      side: p.side === 'bid' ? t('priceAlerts.sideBidShort') : t('priceAlerts.sideAskShort'),
      sign: p.direction === 'above' ? '≥' : '≤',
      threshold: formatPrice(p.threshold, locale),
      price: formatPrice(p.price, locale),
      hub: p.hub || p.baseId,
    })
  }
  if (n.type === 'ROUTE_ALERT') {
    const p = parseRouteAlertParams(n.params)
    if (!p) return t('notification.routeAlertGeneric')
    const r = p.routes[0]
    const text = t('notification.type.ROUTE_ALERT', {
      item: getField(r, 'name') || humanizeCode(r.code),
      from: r.fromName || `#${r.from.slice(-6)}`,
      to: r.toName || `#${r.to.slice(-6)}`,
      profit: formatSigned(r.profit, locale),
    })
    return p.count > 1 ? `${text} ${t('notification.routeAlertMore', { n: p.count - 1 })}` : text
  }
  if (n.type === 'ORDER_UNDERCUT') {
    const p = parseOrderUndercutParams(n.params)
    if (!p) return t('notification.orderUndercutGeneric')
    const o = p.orders[0]
    const text = t('notification.type.ORDER_UNDERCUT', {
      side: o.side === 'bid' ? t('orders.sideBid') : t('orders.sideAsk'),
      item: getField(o, 'name') || humanizeCode(o.code),
      mine: formatPrice(o.myPrice, locale),
      rival: formatPrice(o.rivalPrice, locale),
      hub: p.hub || `#${p.baseId.slice(-6)}`,
    })
    return p.count > 1 ? `${text} ${t('notification.orderUndercutMore', { n: p.count - 1 })}` : text
  }
  if (n.type === 'ORDER_FILLED') {
    const p = parseOrderFilledParams(n.params)
    if (!p) return t('notification.orderFilledGeneric')
    const f = p.fills[0]
    const key = f.side === 'bid'
      ? (f.exact ? 'notification.type.ORDER_FILLED_BID_EXACT' : 'notification.type.ORDER_FILLED_BID')
      : (f.exact ? 'notification.type.ORDER_FILLED_ASK_EXACT' : 'notification.type.ORDER_FILLED_ASK')
    let text = t(key, {
      item: getField(f, 'name') || humanizeCode(f.code),
      qty: f.pieces ? Math.round(f.filledQty).toLocaleString(locale) : formatKg(f.filledQty, locale),
      unit: f.pieces ? t('market.pcs') : t('market.kg'),
      total: formatPrice(f.total, locale),
      hub: p.hub || (p.baseId ? `#${p.baseId.slice(-6)}` : '—'),
    })
    if (p.count > 1) {
      text = `${text} ${t('notification.orderFilledMore', { n: p.count - 1 })}`
    }
    if (typeof p.balance === 'number') {
      text = `${text} ${t('notification.orderFilledBalance', { balance: formatPrice(p.balance, locale) })}`
    }
    return text
  }
  if (n.type === 'WALLET_INCOME') {
    const p = parseWalletIncomeParams(n.params)
    if (!p) return t('notification.walletIncomeGeneric')
    const base = t('notification.type.WALLET_INCOME', {
      delta: formatPrice(p.delta, locale),
      balance: formatPrice(p.balance, locale),
    })
    if (p.matches.length === 0) return base
    const items = p.matches
      .map((m) => {
        const name = getField(m, 'name') || humanizeCode(m.code)
        const hub = m.hub || (m.baseId ? `#${m.baseId.slice(-6)}` : '')
        return hub ? `${name} (${hub})` : name
      })
      .join(', ')
    return `${base} · ${t('notification.type.WALLET_INCOME_MATCH', { items })}`
  }
  if (n.type === 'BOT_ALERT') {
    const p = parseBotAlertParams(n.params)
    if (!p) return t('notification.botAlertGeneric')
    const bot = p.botName || (p.botId ? `Bot ${p.botId.slice(0, 8)}` : 'Bot')
    const coords = typeof p.x === 'number' && typeof p.y === 'number' ? formatCoord(p.x, p.y) : '—'
    if (p.kind === 'idle') {
      return t('notification.type.BOT_ALERT_IDLE', { bot, minutes: p.idleMinutes, coords })
    }
    if (p.kind === 'cargo') {
      return t('notification.type.BOT_ALERT_CARGO', {
        bot,
        cargo: formatPrice(p.cargoKg!, locale),
        threshold: formatPrice(p.thresholdKg!, locale),
        coords,
      })
    }
    if (typeof p.cargoKg === 'number') {
      return t('notification.type.BOT_ALERT_ENERGY_CARGO', { bot, cargo: formatPrice(p.cargoKg, locale), coords })
    }
    return t('notification.type.BOT_ALERT_ENERGY', { bot, coords })
  }
  if (n.type === 'MAP_DEPOSIT_ALERT') {
    const p = parseMapDepositAlertParams(n.params)
    if (!p) return t('notification.mapDepositGeneric')
    const rock = t(`map.cell.${p.rockKey}`, { defaultValue: humanizeCode(p.rockKey) })
    const sat = p.satellite ? SATELLITES.find((s) => s.id === p.satellite) : null
    const lang = locale.toLowerCase().includes('cyrl')
      ? 'uz-cyr'
      : locale.startsWith('uz') ? 'uz' : locale.startsWith('en') ? 'en' : 'ru'
    const place = sat ? satelliteName(sat, lang) : '—'
    const coords = formatCoord(p.x, p.y)
    // protofluid qazilmaydi — o'rnida keyin yangi jins paydo bo'ladi, matni alohida
    const kind = p.rockKey === 'protofluid' ? 'MAP_PROTOFLUID' : 'MAP_DEPOSIT'
    const bot = p.botName || (p.botId ? `Bot ${p.botId.slice(0, 8)}` : 'Bot')
    const text = t(`notification.type.${kind}_${p.trigger === 'bot' ? 'BOT' : 'CHUNK'}`, { bot, rock, place, coords })
    if (kind !== 'MAP_PROTOFLUID' || !p.likely?.length) return text
    const rocks = p.likely.map((k) => t(`map.cell.${k}`, { defaultValue: humanizeCode(k) })).join(', ')
    return t('notification.type.MAP_PROTOFLUID_LIKELY', { text, rocks })
  }
  if (n.type === 'CONTRACT_DEADLINE') {
    const p = parseContractDeadlineParams(n.params)
    if (!p) return t('notification.contractDeadlineGeneric')
    const name = getField(p, 'title') || p.title
    const title = p.corporation ? `${p.corporation} — ${name}` : name
    const mins = Math.max(1, Math.round(p.minutesLeft))
    const hours = Math.floor(mins / 60)
    const remMins = mins % 60
    const timeLeft = hours > 0
      ? remMins > 0
        ? t('contracts.timeShortHoursMin', { hours, minutes: remMins })
        : t('contracts.timeShortHours', { hours })
      : t('contracts.timeShortMinutes', { minutes: mins })
    return t('notification.type.CONTRACT_DEADLINE', { title, timeLeft, progress: p.progressPct })
  }
  if (n.type === 'RECORDER_ALERT') {
    const p = parseRecorderAlertParams(n.params)
    if (!p) return t('notification.recorderAlertGeneric')
    const recorder = p.recorder || 'Recorder'
    if (p.kind === 'resumed') return t('notification.type.RECORDER_ALERT_RESUMED', { recorder })
    return t('notification.type.RECORDER_ALERT_NO_TRAFFIC', {
      recorder,
      minutes: Math.max(1, Math.round(p.minutes ?? 1)),
    })
  }
  return t(`notification.type.${n.type}`, { actor: n.actorUsername ?? '' })
}

/** Header'dagi bildirishnoma qo'ng'irog'i: o'qilmagan badge + dropdown ro'yxat. */
export default function NotificationBell() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const navigate = useNavigate()

  // Shaxsiy WebSocket kanalga ulanish (yangi bildirishnoma → querylar yangilanadi).
  useNotificationSocket(true)

  const { data: unread } = useUnreadCount()
  const { data: page } = useNotifications(0, 20)
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  // Ochilganda boshqa menyularga (profil, til) "yopil" signalini beramiz
  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent('app:menu-open', { detail: 'notif' }))
  }, [open])

  // Boshqa menyu ochilsa bu dropdownni yopamiz — bir vaqtda faqat bittasi ochiq turadi
  useEffect(() => {
    function onOtherOpen(e: Event) {
      if ((e as CustomEvent).detail !== 'notif') setOpen(false)
    }
    window.addEventListener('app:menu-open', onOtherOpen)
    return () => window.removeEventListener('app:menu-open', onOtherOpen)
  }, [])

  const items = page?.content ?? []
  const unreadCount = unread ?? 0

  function handleClick(n: AppNotification) {
    if (!n.read) markRead.mutate(n.id)
    setOpen(false)
    if (n.link) navigate(n.link)
  }

  return (
    <>
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={t('notification.title')}
        className="relative p-1.5 rounded-lg text-skin-muted hover:text-dark-gold hover:bg-dark-hover/60 transition-colors"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 flex items-center justify-center text-[9px] font-bold rounded-full bg-red-500 text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Ochilish animatsiyali, yopilish darhol — backdrop bilan bir xil sabab. */}
      {open && (
          <m.div
            key="notif-panel"
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full mt-2 w-80 max-sm:fixed max-sm:inset-x-2 max-sm:top-14 max-sm:w-auto
              bg-dark-card border border-dark-gold/25
              rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.6),0_0_30px_rgba(200,160,80,0.10)] z-[90] overflow-hidden"
          >
            {/* HUD yuqori gold chizig'i */}
            <span className="block h-0.5 bg-gradient-to-r from-transparent via-dark-gold/60 to-transparent" />
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-dark-border">
              <span className="text-sm font-semibold text-skin-base">{t('notification.title')}</span>
              {unreadCount > 0 && (
                <button
                  onClick={() => markAll.mutate()}
                  className="flex items-center gap-1 text-[10px] text-skin-muted hover:text-dark-gold transition-colors"
                >
                  <Check className="w-3 h-3" />
                  {t('notification.markAllRead')}
                </button>
              )}
            </div>

            {/* Ro'yxat 20rem gacha, past ekranda (yotiq telefon) undan ham kam: panelning qolgan qismi
                (tepadagi joy, sarlavha, «Все уведомления») ~8rem, pastda ~1rem bo'sh joy qoladi. */}
            <div className="max-h-[min(20rem,calc(100dvh-9rem))] overflow-y-auto">
              {items.length === 0 ? (
                <div className="py-8 text-center text-xs text-skin-dark">{t('notification.empty')}</div>
              ) : (
                items.map((n) => {
                  const cfg = ICONS[n.type] ?? { Icon: Bell, cls: 'text-skin-muted' }
                  return (
                    <button
                      key={n.id}
                      onClick={() => handleClick(n)}
                      className={`w-full flex items-start gap-2.5 px-4 py-2.5 text-left hover:bg-dark-hover
                        transition-colors border-b border-dark-border/40 ${!n.read ? 'bg-dark-gold/5' : ''}`}
                    >
                      <cfg.Icon className={`w-4 h-4 shrink-0 mt-0.5 ${cfg.cls}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-skin-base leading-snug">
                          {notificationText(n, t, locale, getField)}
                        </p>
                        <p className="text-[10px] text-skin-muted mt-0.5">
                          {new Date(n.createdAt).toLocaleString()}
                        </p>
                      </div>
                      {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-dark-gold shrink-0 mt-1.5" />}
                    </button>
                  )
                })
              )}
            </div>

            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="block w-full text-center py-2 text-[11px] font-medium text-dark-gold
                border-t border-dark-border hover:bg-dark-hover transition-colors"
            >
              {t('notification.viewAll')}
            </Link>
          </m.div>
        )}
    </div>

      {/* Backdrop — body'ga PORTAL: chat drawer (transform -> stacking context) va boshqa
          qatlamlardan ustun, butun ekranni qoplaydi.

          MUHIM: ATAYLAB framer-motion'siz va DOIM mount qilingan — sababi
          UserDropdown'dagi bilan bir xil: chiqish animatsiyasi tugamasa (boshqa tabga
          o'tilganda requestAnimationFrame to'xtaydi) element DOM'da qolib ketardi va
          opacity 0 bo'lsa ham bosishlarni yutaverardi. */}
      {createPortal(
        <div
          aria-hidden
          onClick={() => setOpen(false)}
          className={`fixed inset-x-0 bottom-0 top-14 z-[42] bg-black/40
            transition-opacity duration-150
            ${open ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        />,
        document.body,
      )}
    </>
  )
}

import type { TFunction } from 'i18next'
import type { AppNotification } from '../api/notifications'
import { parseOrderFilledParams, parseOrderUndercutParams, parseWalletIncomeParams } from '../api/orderWatch'
import { parseRouteAlertParams } from '../api/routeAlerts'
import { notificationText } from '../components/layout/NotificationBell'
import { formatKg, formatPrice, formatSigned, humanizeCode } from './market'

export interface NotificationDetails {
  title: string
  hub?: string
  lines: string[]
  meta?: string[]
  quote?: string
}

/**
 * Telegram'ga ketadigan batafsil xabarning barcha qatorlarini saytdagi bildirishnomalar
 * sahifasi uchun hosil qiladi (bitta qatordan ko'proq ma'lumot bilan).
 */
export function formatNotificationDetails(
  n: AppNotification,
  t: TFunction,
  locale: string,
  getField: (obj: unknown, field: string) => string,
): NotificationDetails {
  if (n.type === 'ORDER_FILLED') {
    const p = parseOrderFilledParams(n.params)
    if (!p) return { title: t('notification.orderFilledGeneric'), lines: [] }
    const hub = p.hub || (p.baseId ? `#${p.baseId.slice(-6)}` : '—')
    const lines = p.fills.map((f) => {
      const item = getField(f, 'name') || humanizeCode(f.code)
      const qty = f.pieces ? Math.round(f.filledQty).toLocaleString(locale) : formatKg(f.filledQty, locale)
      const unit = f.pieces ? t('market.pcs') : t('market.kg')
      const price = formatPrice(f.price, locale)
      const total = formatPrice(f.total, locale)
      const op = f.exact ? '=' : '≈'
      const prefix = f.side === 'bid' ? t('notificationsPage.boughtPrefix') : t('notificationsPage.soldPrefix')
      let tail = ''
      if (f.complete) {
        tail = ` (${t('notificationsPage.filledFull')})`
      } else if (typeof f.remainingQty === 'number') {
        const rem = f.pieces ? Math.round(f.remainingQty).toLocaleString(locale) : formatKg(f.remainingQty, locale)
        tail = ` (${t('notificationsPage.filledLeft', { rem, unit })})`
      }
      return `${prefix} ${item}: ${qty} ${unit} × ${price} ₣ ${op} ${total} ₣${tail}`
    })
    const more = p.count - p.fills.length
    if (more > 0) {
      lines.push(t('notification.orderFilledMore', { n: more }))
    }
    const meta: string[] = []
    if (typeof p.cashback === 'number' && p.cashback > 0.005) {
      meta.push(t('notificationsPage.cashbackMeta', { cashback: formatPrice(p.cashback, locale) }))
    }
    if (typeof p.balance === 'number') {
      meta.push(t('notificationsPage.balanceMeta', { balance: formatPrice(p.balance, locale) }))
    }
    return {
      title: t('notificationsPage.orderFilledTitle'),
      hub,
      lines,
      meta: meta.length > 0 ? meta : undefined,
    }
  }

  if (n.type === 'WALLET_INCOME') {
    const p = parseWalletIncomeParams(n.params)
    if (!p) return { title: t('notification.walletIncomeGeneric'), lines: [] }
    const lines = [
      t('notification.type.WALLET_INCOME', {
        delta: formatPrice(p.delta, locale),
        balance: formatPrice(p.balance, locale),
      }),
    ]
    if (p.matches.length > 0) {
      const items = p.matches
        .map((m) => {
          const name = getField(m, 'name') || humanizeCode(m.code)
          const hub = m.hub || (m.baseId ? `#${m.baseId.slice(-6)}` : '')
          return hub ? `${name} (${hub})` : name
        })
        .join(', ')
      lines.push(t('notification.type.WALLET_INCOME_MATCH', { items }))
    }
    return { title: t('notification.walletIncomeGeneric'), lines }
  }

  if (n.type === 'ORDER_UNDERCUT') {
    const p = parseOrderUndercutParams(n.params)
    if (!p) return { title: t('notification.orderUndercutGeneric'), lines: [] }
    const hub = p.hub || `#${p.baseId.slice(-6)}`
    const lines = p.orders.map((o) => {
      const side = o.side === 'bid' ? t('orders.sideBid') : t('orders.sideAsk')
      const item = getField(o, 'name') || humanizeCode(o.code)
      return `${side} ${item}: ${formatPrice(o.myPrice, locale)} ₣ → ${formatPrice(o.rivalPrice, locale)} ₣`
    })
    const more = p.count - p.orders.length
    if (more > 0) {
      lines.push(t('notification.orderUndercutMore', { n: more }))
    }
    return { title: t('notification.orderUndercutGeneric'), hub, lines }
  }

  if (n.type === 'ROUTE_ALERT') {
    const p = parseRouteAlertParams(n.params)
    if (!p) return { title: t('notification.routeAlertGeneric'), lines: [] }
    const lines = p.routes.map((r) => {
      const item = getField(r, 'name') || humanizeCode(r.code)
      const from = r.fromName || `#${r.from.slice(-6)}`
      const to = r.toName || `#${r.to.slice(-6)}`
      return `${item}: ${from} → ${to} — ${formatSigned(r.profit, locale)} ₣`
    })
    const more = p.count - p.routes.length
    if (more > 0) {
      lines.push(t('notification.routeAlertMore', { n: more }))
    }
    return { title: t('notification.routeAlertGeneric'), hub: p.hub || undefined, lines }
  }

  if (n.type === 'CHAT_MENTION') {
    const title = notificationText(n, t, locale, getField)
    let quote: string | undefined
    if (n.params) {
      try {
        const parsed = JSON.parse(n.params) as { text?: unknown }
        if (typeof parsed?.text === 'string' && parsed.text.trim()) {
          quote = parsed.text.trim()
        }
      } catch {
        // noto'g'ri JSON — e'tiborsiz
      }
    }
    return { title, lines: [], quote }
  }

  return {
    title: notificationText(n, t, locale, getField),
    lines: [],
  }
}

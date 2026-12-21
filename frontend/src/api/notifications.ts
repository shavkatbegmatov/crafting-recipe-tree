import client from './client'

export type NotificationType =
  | 'ACCESS_REQUEST_SUBMITTED'
  | 'ACCESS_REQUEST_APPROVED'
  | 'ACCESS_REQUEST_REJECTED'
  | 'CHAT_MENTION'
  | 'PRICE_ALERT'
  | 'ROUTE_ALERT'
  | 'ORDER_UNDERCUT'
  | 'ORDER_FILLED'
  | 'WALLET_INCOME'
  | 'BOT_ALERT'
  | 'MAP_DEPOSIT_ALERT'
  | 'CONTRACT_DEADLINE'
  | 'RECORDER_ALERT'

export interface AppNotification {
  id: number
  /** Matn frontend i18n'da shu tur bo'yicha render qilinadi. */
  type: NotificationType
  /** Voqeani keltirib chiqargan foydalanuvchi (nullable). */
  actorUsername: string | null
  /** Bosilganda o'tiladigan ichki yo'l (nullable). */
  link: string | null
  /** Turga xos ma'lumot JSON matn ko'rinishida (masalan PRICE_ALERT: item, narx, hab); nullable. */
  params?: string | null
  read: boolean
  createdAt: string
}

export interface PagedNotifications {
  content: AppNotification[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export async function fetchNotifications(
  page = 0,
  size = 20,
  opts?: { types?: NotificationType[]; unreadOnly?: boolean },
): Promise<PagedNotifications> {
  const params: Record<string, unknown> = { page, size }
  if (opts?.types && opts.types.length > 0) {
    params.types = opts.types.join(',')
  }
  if (opts?.unreadOnly) {
    params.unreadOnly = true
  }
  const { data } = await client.get('/notifications', { params })
  return data
}

export async function fetchUnreadCount(): Promise<number> {
  const { data } = await client.get('/notifications/unread-count')
  return data.count
}

export async function markNotificationRead(id: number): Promise<void> {
  await client.post(`/notifications/${id}/read`)
}

export async function markAllNotificationsRead(): Promise<void> {
  await client.post('/notifications/read-all')
}

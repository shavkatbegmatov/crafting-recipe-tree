import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Client } from '@stomp/stompjs'
import { getWsUrl } from '../utils/wsUrl'
import type { MarketLiveUpdate } from '../api/market'
import { useMarketLiveHandler } from './useMarket'
import type { NotificationType } from '../api/notifications'
import {
  fetchNotifications,
  fetchUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
} from '../api/notifications'

export function useNotifications(
  page = 0,
  size = 20,
  enabled = true,
  opts?: { types?: NotificationType[]; unreadOnly?: boolean },
) {
  const typesKey = opts?.types?.length ? opts.types.join(',') : ''
  const unreadKey = !!opts?.unreadOnly
  return useQuery({
    queryKey: ['notifications', page, size, typesKey, unreadKey],
    queryFn: () => fetchNotifications(page, size, opts),
    enabled,
    staleTime: 15_000,
  })
}

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: ['notificationsUnread'],
    queryFn: fetchUnreadCount,
    enabled,
    staleTime: 15_000,
  })
}

function useInvalidateNotifications() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['notifications'] })
    qc.invalidateQueries({ queryKey: ['notificationsUnread'] })
    qc.invalidateQueries({ queryKey: ['marketDeals'] })
    // Narx bildirishnomasi kelsa shartning "ishladi" holati ham o'zgaradi
    qc.invalidateQueries({ queryKey: ['priceAlerts'] })
  }
}

export function useMarkNotificationRead() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: (id: number) => markNotificationRead(id),
    onSuccess: invalidate,
  })
}

export function useMarkAllNotificationsRead() {
  const invalidate = useInvalidateNotifications()
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: invalidate,
  })
}

/**
 * Login bo'lganda foydalanuvchining shaxsiy STOMP kanaliga ({@code /user/queue/notifications})
 * ulanadi va yangi bildirishnoma kelganda bildirishnoma querylarini yangilaydi.
 * Shu ulanish orqali market yangiliklari ({@code /topic/market}) ham keladi — narx o'zgarsa
 * ochiq sahifalar darhol yangilanadi. Chat ulanishidan mustaqil — login davomida doimo faol.
 */
export function useNotificationSocket(enabled: boolean) {
  const invalidate = useInvalidateNotifications()
  const qc = useQueryClient()
  const onMarket = useMarketLiveHandler()
  // Ulanish qayta ochilmasin — eng so'nggi funksiya ref orqali chaqiriladi
  const onMarketRef = useRef(onMarket)
  useEffect(() => {
    onMarketRef.current = onMarket
  }, [onMarket])

  useEffect(() => {
    if (!enabled) return
    const token = localStorage.getItem('token')
    if (!token) return

    let cancelled = false
    let connectedBefore = false
    let client: Client | null = null
    // STOMP kutubxonasi alohida chunk'da: tizimga kirmagan foydalanuvchiga u kerak emas
    import('@stomp/stompjs')
      .then(({ Client }) => {
        if (cancelled) return
        const stomp = new Client({
          brokerURL: getWsUrl(),
          connectHeaders: { Authorization: `Bearer ${token}` },
          reconnectDelay: 5000,
          heartbeatIncoming: 10000,
          heartbeatOutgoing: 10000,
          onConnect: () => {
            if (cancelled) return
            stomp.subscribe('/user/queue/notifications', () => invalidate())
            stomp.subscribe('/topic/market', (msg) => {
              try {
                onMarketRef.current(JSON.parse(msg.body) as MarketLiveUpdate)
              } catch {
                // buzilgan xabar — e'tiborsiz (davriy so'rov baribir yangilaydi)
              }
            })
            // Uzilish paytida kelgan narxlar o'tkazib yuborilgan bo'lishi mumkin
            if (connectedBefore) {
              qc.invalidateQueries({
                predicate: (q) => q.queryKey[0] === 'market' && ['bases', 'latest', 'history'].includes(String(q.queryKey[1])),
              })
            }
            connectedBefore = true
          },
        })
        client = stomp
        stomp.activate()
      })
      .catch(() => {
        // chunk yuklanmadi (deploydan keyin eski tab) — utils/staleChunk sahifani yangilaydi
      })

    return () => {
      cancelled = true
      client?.deactivate()
    }
    // invalidate barqaror (useQueryClient) — qayta ulanishni faqat enabled boshqaradi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])
}

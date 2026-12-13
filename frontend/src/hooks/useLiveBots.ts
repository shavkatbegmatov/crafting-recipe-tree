import { useEffect, useState } from 'react'
import { Client } from '@stomp/stompjs'
import type { MapBotsLiveMessage } from '../api/map'
import { applyLive } from '../utils/mapBots'
import type { LiveBotState } from '../utils/mapBots'
import { getWsUrl } from '../utils/wsUrl'

export const LIVE_BOTS_QUEUE = '/user/queue/map-bots'

export interface LiveBots {
  bots: ReadonlyMap<string, LiveBotState>
  /** WebSocket ulangan — jonli joylar kelishi mumkin. */
  connected: boolean
}

const EMPTY: ReadonlyMap<string, LiveBotState> = new Map()

/**
 * Botlarning hozirgi joyi real vaqtda: recorder har ~2 s yuboradi, sayt bot egasiga
 * `/user/queue/map-bots` orqali uzatadi. Faqat xarita sahifasida ulanadi.
 */
export function useLiveBots(enabled: boolean): LiveBots {
  const [bots, setBots] = useState<ReadonlyMap<string, LiveBotState>>(EMPTY)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    if (!enabled) return
    const token = localStorage.getItem('token')
    if (!token) return
    let cancelled = false
    const client = new Client({
      brokerURL: getWsUrl(),
      connectHeaders: { Authorization: `Bearer ${token}` },
      reconnectDelay: 5000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      onConnect: () => {
        if (cancelled) return
        setConnected(true)
        client.subscribe(LIVE_BOTS_QUEUE, (msg) => {
          try {
            const data = JSON.parse(msg.body) as MapBotsLiveMessage
            if (Array.isArray(data.bots) && data.bots.length) setBots((prev) => applyLive(prev, data.bots))
          } catch {
            // buzilgan xabar — e'tiborsiz (davriy so'rov baribir yangilaydi)
          }
        })
      },
      onWebSocketClose: () => {
        if (!cancelled) setConnected(false)
      },
      onStompError: () => {
        if (!cancelled) setConnected(false)
      },
    })
    client.activate()
    return () => {
      cancelled = true
      setConnected(false)
      client.deactivate()
    }
  }, [enabled])

  return { bots, connected }
}

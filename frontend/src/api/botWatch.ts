import client from './client'

/** Botlarni kuzatish sozlamasi (har foydalanuvchida bitta). */
export interface BotWatch {
  enabled: boolean
  idleMinutes: number | null
  cargoKg: number | null
  lowEnergy: boolean
}

export const BOT_WATCH_OFF: BotWatch = { enabled: false, idleMinutes: null, cargoKg: null, lowEnergy: false }

export async function fetchBotWatch(): Promise<BotWatch> {
  const { data } = await client.get('/bot-watch')
  return data
}

export async function saveBotWatch(payload: {
  enabled?: boolean
  idleMinutes: number | null
  cargoKg: number | null
  lowEnergy: boolean
}): Promise<BotWatch> {
  const { data } = await client.put('/bot-watch', payload)
  return data
}

export async function deleteBotWatch(): Promise<void> {
  await client.delete('/bot-watch')
}

export type BotAlertKind = 'idle' | 'cargo' | 'energy'

export interface BotAlertParams {
  kind: BotAlertKind
  botId: string
  botName?: string | null
  x?: number
  y?: number
  idleMinutes?: number
  cargoKg?: number
  thresholdKg?: number
  energy?: number
}

export function parseBotAlertParams(raw: string | null | undefined): BotAlertParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || typeof p.kind !== 'string') return null
    if (p.kind === 'idle' && typeof p.idleMinutes !== 'number') return null
    if (p.kind === 'cargo' && (typeof p.cargoKg !== 'number' || typeof p.thresholdKg !== 'number')) return null
    if (p.kind !== 'idle' && p.kind !== 'cargo' && p.kind !== 'energy') return null
    return p as BotAlertParams
  } catch {
    return null
  }
}

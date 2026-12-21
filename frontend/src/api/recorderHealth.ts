/**
 * Recorder holati (heartbeat) va uning bildirishnomasi. Alohida kichik modul: header'dagi
 * bildirishnomalar ham ishlatadi — asosiy chunk'ga butun `api/market` tortilmasin.
 */

/**
 * online — o'yin trafigini ko'ryapti; idle — ishlayapti, o'yin yopiq; no_traffic — o'yin
 * ulangan, lekin trafik ko'rinmayapti; offline — bir necha daqiqadan beri jim.
 */
export interface RecorderHealth {
  status: 'online' | 'idle' | 'no_traffic' | 'offline'
  heartbeatAt: string
  lastPacketAt: string | null
}

/** RECORDER_ALERT bildirishnomasi: o'yin ulangan, lekin trafik yo'q yoki yana ishlayapti. */
export interface RecorderAlertParams {
  kind: 'no_traffic' | 'resumed'
  tokenId?: number
  recorder?: string | null
  minutes?: number
}

export function parseRecorderAlertParams(raw: string | null | undefined): RecorderAlertParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || (p.kind !== 'no_traffic' && p.kind !== 'resumed')) return null
    return p as RecorderAlertParams
  } catch {
    return null
  }
}

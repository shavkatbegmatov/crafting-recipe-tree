/**
 * Hablar orasidagi parvoz vaqti (daqiqa) va reysning soatiga foydasi. Vaqtni foydalanuvchi o'zi
 * kiritadi (bazalarning xaritadagi joyi saytda yo'q) — brauzerda saqlanadi. Vaqt ikki tomonga
 * bir xil: juftlik kaliti tartibsiz.
 */

const TIMES_KEY = 'trade.flightMinutes'
const STOP_KEY = 'trade.stopMinutes'

/** Juftlik kaliti → parvoz daqiqalari */
export type FlightTimes = Readonly<Record<string, number>>

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

export function flightMinutes(times: FlightTimes, a: string, b: string): number | null {
  const m = times[pairKey(a, b)]
  return typeof m === 'number' && m > 0 ? m : null
}

/**
 * Bitta reysga ketadigan vaqt: parvoz va manzildagi to'xtash (sotish, keyingi yukni olish).
 * Parvoz vaqti kiritilmagan bo'lsa null.
 */
export function legMinutes(times: FlightTimes, a: string, b: string, stop: number): number | null {
  const m = flightMinutes(times, a, b)
  return m == null ? null : m + Math.max(0, stop)
}

/** Soatiga foyda; vaqt noma'lum bo'lsa null. */
export function perHour(profit: number, minutes: number | null): number | null {
  return minutes != null && minutes > 0 ? (profit * 60) / minutes : null
}

/**
 * Soatiga foyda bo'yicha tartib: vaqti ma'lumlari kattasidan, keyin vaqti noma'lumlari — foydasi
 * bo'yicha. Tartib barqaror.
 */
export function rankByHour<T>(items: readonly T[], profit: (x: T) => number, minutes: (x: T) => number | null): T[] {
  const rate = (x: T) => perHour(profit(x), minutes(x))
  return [...items].sort((a, b) => {
    const x = rate(a)
    const y = rate(b)
    if (x != null && y != null) return y - x
    if (x != null) return -1
    if (y != null) return 1
    return profit(b) - profit(a)
  })
}

export function loadFlightTimes(): FlightTimes {
  try {
    const raw = JSON.parse(localStorage.getItem(TIMES_KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

export function saveFlightTimes(times: FlightTimes) {
  try {
    localStorage.setItem(TIMES_KEY, JSON.stringify(times))
  } catch {
    // Xususiy rejimda saqlanmasa ham ishlayveradi
  }
}

export function loadStopMinutes(): number {
  try {
    const v = Number(localStorage.getItem(STOP_KEY) ?? '0')
    return Number.isFinite(v) && v > 0 ? v : 0
  } catch {
    return 0
  }
}

export function saveStopMinutes(stop: number) {
  try {
    localStorage.setItem(STOP_KEY, String(stop))
  } catch {
    // Xususiy rejimda saqlanmasa ham ishlayveradi
  }
}

/** Juftlik vaqtini o'rnatish (null — o'chirish); yangi obyekt qaytaradi. */
export function withFlight(times: FlightTimes, a: string, b: string, minutes: number | null): FlightTimes {
  const next: Record<string, number> = { ...times }
  const key = pairKey(a, b)
  if (minutes != null && minutes > 0) next[key] = minutes
  else delete next[key]
  return next
}

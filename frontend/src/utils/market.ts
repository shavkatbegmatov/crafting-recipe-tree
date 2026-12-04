/**
 * Market sahifasi uchun sof yordamchilar: nom, formatlash, grafik shkalasi.
 * React'ga bog'liq emas — unit testlar bilan qoplangan (market.test.ts).
 */

/** i18n tili → Intl locale. */
export function intlLocale(lang: string): string {
  switch (lang) {
    case 'ru': return 'ru-RU'
    case 'uz': return 'uz-Latn-UZ'
    case 'uz-cyr': return 'uz-Cyrl-UZ'
    default: return 'en-US'
  }
}

/** O'yin kodi → o'qiladigan nom: "MeteoricIron" → "Meteoric Iron", "Drill2" → "Drill 2". */
export function humanizeCode(code: string): string {
  return code
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
}

/** Narx (₣/kg): kichik qiymatlarda 2 kasr, kattalarda butun. */
export function formatPrice(v: number | null | undefined, locale: string): string {
  if (v == null) return '—'
  const digits = Math.abs(v) >= 1000 ? 0 : 2
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)
}

/** Miqdor (kg). */
export function formatKg(v: number | null | undefined, locale: string): string {
  if (v == null) return '—'
  return new Intl.NumberFormat(locale, { maximumFractionDigits: v >= 100 ? 0 : 2 }).format(v)
}

/** O'q yorlig'i: 10 000 dan boshlab ixcham (10K), undan pastda to'liq. */
export function formatTick(v: number, locale: string, compact: boolean): string {
  return new Intl.NumberFormat(locale, compact
    ? { notation: 'compact', maximumFractionDigits: 1 }
    : { maximumFractionDigits: Math.abs(v) < 10 ? 2 : 0 }).format(v)
}

/** Foiz o'zgarish; solishtirish yo'q yoki nol bo'lsa — null. */
export function percentChange(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null || previous === 0) return null
  return ((current - previous) / previous) * 100
}

/** "Chiroyli" qadam bilan o'q belgilari (1, 2, 2.5, 5 × 10^n). */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!isFinite(min) || !isFinite(max)) return []
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1
    min -= pad
    max += pad
  }
  const rawStep = (max - min) / Math.max(1, count)
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= rawStep) ?? 10 * mag
  const start = Math.floor(min / step) * step
  const ticks: number[] = []
  // i * step — yig'ilib boradigan float xatosiz; oxirgi belgi max'dan kichik qolmasin
  for (let i = 0; i < 50; i++) {
    const v = Number((start + i * step).toPrecision(12))
    ticks.push(v)
    if (v >= max) break
  }
  return ticks
}

/**
 * Y o'q oralig'i. O'yinchilar ataylab bema'ni narx qo'yadi (masalan 999 999 999 999) —
 * bunday qiymat medianadan 20 baravar katta bo'lsa shkalaga kiritilmaydi, aks holda
 * qolgan butun grafik bitta chiziqqa yopishib qolardi. Qiymat tooltip va jadvalda qoladi.
 */
export function valueDomain(values: number[]): { min: number; max: number; clipped: boolean } | null {
  const finite = values.filter((v) => Number.isFinite(v))
  if (finite.length === 0) return null
  const sorted = [...finite].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  const limit = median > 0 ? median * 20 : Infinity
  const kept = sorted.filter((v) => v <= limit)
  const min = kept[0]
  const max = kept[kept.length - 1]
  return { min, max, clipped: kept.length < sorted.length }
}

/** Eng yaqin nuqta indeksi (xs o'sish tartibida). */
export function nearestIndex(xs: number[], x: number): number {
  if (xs.length === 0) return -1
  let lo = 0
  let hi = xs.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  return Math.abs(xs[lo] - x) <= Math.abs(xs[hi] - x) ? lo : hi
}

/** "5 daqiqa oldin" — Intl.RelativeTimeFormat bilan, eng mos birlikda. */
export function relativeTime(iso: string, locale: string, now = Date.now()): string {
  const diffSec = Math.round((Date.parse(iso) - now) / 1000)
  const abs = Math.abs(diffSec)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (abs < 60) return rtf.format(diffSec, 'second')
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour')
  return rtf.format(Math.round(diffSec / 86400), 'day')
}

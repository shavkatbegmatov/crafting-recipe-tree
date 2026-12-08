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

/** Ishorali qiymat (foyda/zarar): "+1 234", "−5,20"; null — tire. */
export function formatSigned(v: number | null, locale: string): string {
  if (v == null) return '—'
  const digits = Math.abs(v) >= 1000 ? 0 : 2
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: 'exceptZero',
  }).format(v)
}

/** Ishorali foiz soni (% belgisisiz): 100 dan katta bo'lsa butun. */
export function formatSignedPct(v: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 1, signDisplay: 'exceptZero',
  }).format(v)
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

type RelUnit = 'second' | 'minute' | 'hour' | 'day'

/**
 * O'zbekcha nisbiy vaqt (CLDR shakllari). Brauzerlar (Chrome) o'zbek tili uchun
 * `Intl.RelativeTimeFormat` ma'lumotini bermaydi va "-57 min" qaytaradi — shuning uchun o'zimiz.
 */
const UZ_RELATIVE = {
  latn: {
    second: 'soniya', minute: 'daqiqa', hour: 'soat', day: 'kun',
    ago: 'oldin', after: 'dan keyin', now: 'hozir', yesterday: 'kecha', tomorrow: 'ertaga',
  },
  cyrl: {
    second: 'сония', minute: 'дақиқа', hour: 'соат', day: 'кун',
    ago: 'олдин', after: 'дан сўнг', now: 'ҳозир', yesterday: 'кеча', tomorrow: 'эртага',
  },
} as const

function formatRelative(value: number, unit: RelUnit, locale: string): string {
  if (!/^uz\b/i.test(locale)) {
    return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(value, unit)
  }
  const w = /cyrl/i.test(locale) ? UZ_RELATIVE.cyrl : UZ_RELATIVE.latn
  if (value === 0) return w.now
  if (unit === 'day' && value === -1) return w.yesterday
  if (unit === 'day' && value === 1) return w.tomorrow
  const n = Math.abs(value)
  return value < 0 ? `${n} ${w[unit]} ${w.ago}` : `${n} ${w[unit]}${w.after}`
}

/** "5 daqiqa oldin" — eng mos birlikda (o'zbekchasi brauzerga bog'liq emas). */
export function relativeTime(iso: string, locale: string, now = Date.now()): string {
  const diffSec = Math.round((Date.parse(iso) - now) / 1000)
  const abs = Math.abs(diffSec)
  if (abs < 60) return formatRelative(diffSec, 'second', locale)
  if (abs < 3600) return formatRelative(Math.round(diffSec / 60), 'minute', locale)
  if (abs < 86400) return formatRelative(Math.round(diffSec / 3600), 'hour', locale)
  return formatRelative(Math.round(diffSec / 86400), 'day', locale)
}

/**
 * Ma'lumot yoshi qisqa ko'rinishda: birlik va son ("12 мин", "3 ч" — matnni i18n beradi).
 * 1 daqiqadan kam — `now`.
 */
export function ageParts(iso: string, now = Date.now()): { unit: 'now' | 'min' | 'hour' | 'day'; n: number } {
  // relativeTime bilan bir xil chegara va yaxlitlash — yonma-yon "2 ч" va "2 часа назад" chiqsin,
  // "1 ч" va "2 часа назад" emas
  const sec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (sec < 60) return { unit: 'now', n: 0 }
  if (sec < 3600) return { unit: 'min', n: Math.round(sec / 60) }
  if (sec < 86400) return { unit: 'hour', n: Math.round(sec / 3600) }
  return { unit: 'day', n: Math.round(sec / 86400) }
}

/**
 * Hab "jonli" — market hozir kimningdir o'yinida ochiq: o'yin narxni ~30 s da yuboradi,
 * recorder o'zgarmagan narxni ham tasdiqlaydi. Shuncha vaqt ichida tasdiq kelmasa — jonli emas.
 */
export const LIVE_MS = 120_000

export function isLive(seenAt: string | null | undefined, now = Date.now()): boolean {
  if (!seenAt) return false
  const age = now - Date.parse(seenAt)
  return age >= -LIVE_MS && age <= LIVE_MS
}

/** Ikki vaqtdan keyingisi (ISO); biri yo'q bo'lsa — ikkinchisi. */
export function laterIso(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null
  if (!b) return a
  return Date.parse(a) >= Date.parse(b) ? a : b
}

/** Musbat son yoki null (bo'sh / noto'g'ri kiritilgan). Bo'shliq va vergul ham qabul qilinadi. */
export function parseAmount(s: string): number | null {
  const v = Number(s.replace(/\s/g, '').replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(v) && v > 0 ? v : null
}

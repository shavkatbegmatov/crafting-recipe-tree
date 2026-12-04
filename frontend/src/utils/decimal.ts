/** Miqdorlar backend'da NUMERIC(14,4) — frontend ham 4 xonagacha yaxlitlaydi. */
export const QTY_DECIMALS = 4

/** Suzuvchi nuqta qoldiqlarini olib tashlaydi: 27.08 - 27 → 0.08 (0.0799999999999983 emas). */
export function roundQty(n: number, decimals = QTY_DECIMALS): number {
  const f = 10 ** decimals
  return Math.round(n * f) / f
}

/**
 * Foydalanuvchi kiritgan sonni o'qiydi. O'yinda kasr vergul bilan ham yoziladi ("27,08"),
 * shuning uchun nuqta ham, vergul ham qabul qilinadi. Bo'sh yoki noto'g'ri qator → null.
 */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(/\s+/g, '').replace(',', '.')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Miqdorni ortiqcha nollarsiz ko'rsatadi: 27.08 → "27.08", 5 → "5". */
export function formatQty(n: number, decimals = QTY_DECIMALS): string {
  return String(roundQty(n, decimals))
}

/** Pul miqdori: 5000 → "5 000.00". */
export function formatMoney(n: number): string {
  const [int, frac] = n.toFixed(2).split('.')
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.${frac}`
}

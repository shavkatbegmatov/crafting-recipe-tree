import axios from 'axios'

/**
 * Server kirishni haqiqatan rad etdimi (token eskirgan yoki akkaunt bloklangan). Javob umuman kelmasa, 5xx yoki
 * proksining 404 sahifasi bo'lsa — server vaqtincha ishlamayapti (masalan deploy ketyapti), token esa yaroqli.
 */
export function isSessionRejected(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false
  const status = error.response?.status
  return status === 401 || status === 403
}

/** Qayta urinishgacha kutish, ms: 1, 2, 4, 8 s, keyin har 10 s. */
export const reconnectDelay = (attempt: number) => Math.min(10_000, 1000 * 2 ** attempt)

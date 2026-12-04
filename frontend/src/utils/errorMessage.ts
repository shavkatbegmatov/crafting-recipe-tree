import axios from 'axios'

/**
 * API/umumiy xatodan foydalanuvchiga ko'rsatish uchun xabar chiqaradi.
 * Backend xato tanasi ikki xil bo'ladi:
 *  - GlobalExceptionHandler: {error: "Bad Request", message: "<aniq sabab>"} — sabab {@code message}da;
 *  - ayrim controller'lar: {error: "USERNAME_TAKEN"} — faqat kod.
 * Shuning uchun avval aniqroq {@code message}, keyin {@code error} olinadi.
 */
export function getErrorMessage(error: unknown, fallback = 'Xatolik yuz berdi'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: string; message?: string } | undefined
    return data?.message || data?.error || error.message || fallback
  }
  if (error instanceof Error) return error.message
  return fallback
}

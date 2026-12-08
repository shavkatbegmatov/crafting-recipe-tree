import { useQuery } from '@tanstack/react-query'
import { fetchTelegramStatus } from '../api/telegram'

export const TELEGRAM_KEY = ['telegram'] as const

/**
 * Telegram holati. {@code polling} — foydalanuvchi botda «Start» bosishini kutayotganda
 * har 3 soniyada qayta so'raladi (ulanish webhook orqali serverda bo'ladi).
 */
export function useTelegramStatus(enabled: boolean, polling = false) {
  return useQuery({
    queryKey: TELEGRAM_KEY,
    queryFn: fetchTelegramStatus,
    enabled,
    staleTime: 60_000,
    refetchInterval: polling ? 3000 : false,
  })
}

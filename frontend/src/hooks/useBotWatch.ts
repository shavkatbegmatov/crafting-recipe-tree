import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BOT_WATCH_OFF, deleteBotWatch, fetchBotWatch, saveBotWatch, type BotWatch } from '../api/botWatch'

const KEY = ['botWatch'] as const

/** Botlar holatini kuzatish sozlamasi. */
export function useBotWatch(enabled = true) {
  return useQuery({ queryKey: KEY, queryFn: fetchBotWatch, enabled, staleTime: 60_000 })
}

export function useSaveBotWatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: saveBotWatch,
    onSuccess: (data) => qc.setQueryData<BotWatch>(KEY, data),
  })
}

export function useDeleteBotWatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: deleteBotWatch,
    onSuccess: () => qc.setQueryData<BotWatch>(KEY, BOT_WATCH_OFF),
  })
}

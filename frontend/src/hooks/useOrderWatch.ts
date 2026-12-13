import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteOrderWatch, fetchOrderWatch, ORDER_WATCH_OFF, saveOrderWatch, type OrderWatch,
} from '../api/orderWatch'

const KEY = ['orderWatch'] as const

/** O'yindagi orderlarimni kuzatish sozlamasi (nik va bildirishnoma). */
export function useOrderWatch(enabled = true) {
  return useQuery({ queryKey: KEY, queryFn: fetchOrderWatch, enabled, staleTime: 60_000 })
}

export function useSaveOrderWatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ nick, alerts }: { nick: string; alerts: boolean }) => saveOrderWatch(nick, alerts),
    onSuccess: (data) => qc.setQueryData<OrderWatch>(KEY, data),
  })
}

export function useDeleteOrderWatch() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: deleteOrderWatch,
    onSuccess: () => qc.setQueryData<OrderWatch>(KEY, ORDER_WATCH_OFF),
  })
}

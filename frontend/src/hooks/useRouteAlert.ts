import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { deleteRouteAlert, fetchRouteAlert, saveRouteAlert, type RouteAlert } from '../api/routeAlerts'

const KEY = ['routeAlert'] as const

/** Foydali yo'llar haqida bildirishnoma sozlamasi. */
export function useRouteAlert(enabled = true) {
  return useQuery({ queryKey: KEY, queryFn: fetchRouteAlert, enabled, staleTime: 60_000 })
}

export function useSaveRouteAlert() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (minProfit: number) => saveRouteAlert(minProfit),
    onSuccess: (data) => qc.setQueryData<RouteAlert>(KEY, data),
  })
}

export function useDeleteRouteAlert() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: deleteRouteAlert,
    onSuccess: () => qc.setQueryData<RouteAlert>(KEY, { enabled: false, minProfit: null }),
  })
}

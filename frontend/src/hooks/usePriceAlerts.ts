import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createPriceAlert,
  deletePriceAlert,
  fetchPriceAlerts,
  type PriceAlertRequest,
} from '../api/priceAlerts'

/** Mening narx shartlarim (barcha itemlar). */
export function usePriceAlerts(enabled = true) {
  return useQuery({
    queryKey: ['priceAlerts'],
    queryFn: fetchPriceAlerts,
    enabled,
    staleTime: 30_000,
  })
}

export function useCreatePriceAlert() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (req: PriceAlertRequest) => createPriceAlert(req),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['priceAlerts'] }),
  })
}

export function useDeletePriceAlert() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deletePriceAlert(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['priceAlerts'] }),
  })
}

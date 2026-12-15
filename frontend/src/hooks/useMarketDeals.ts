import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createManualMarketDeal,
  deleteMarketDeal,
  fetchMarketDealHistory,
  type ManualMarketDealInput,
} from '../api/marketDeals'

export function useMarketDealHistory(
  params: { days?: number; side?: 'ask' | 'bid'; baseId?: string },
  enabled = true,
) {
  return useQuery({
    queryKey: ['marketDeals', params.days ?? 'all', params.side ?? 'all', params.baseId ?? 'all'],
    queryFn: () => fetchMarketDealHistory(params),
    enabled,
    staleTime: 15_000,
  })
}

export function useCreateManualDeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: ManualMarketDealInput) => createManualMarketDeal(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['marketDeals'] }),
  })
}

export function useDeleteMarketDeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deleteMarketDeal(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['marketDeals'] }),
  })
}

import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createMarketToken,
  fetchMarketBases,
  fetchMarketHistory,
  fetchMarketLatest,
  fetchMarketTokens,
  revokeMarketToken,
} from '../api/market'

// Recorder market ochiq turganda ~30 soniyada yangi snapshot yuboradi —
// sahifa ochiq tursa narxlar o'zi yangilanib tursin.
const REFRESH_MS = 60_000

export function useMarketBases(enabled = true) {
  return useQuery({
    queryKey: ['market', 'bases'],
    queryFn: fetchMarketBases,
    enabled,
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
  })
}

export function useMarketLatest(base: string | null) {
  return useQuery({
    queryKey: ['market', 'latest', base],
    queryFn: () => fetchMarketLatest(base!),
    enabled: !!base,
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

/** Bir nechta habning oxirgi snapshoti — har biri o'z so'rovi (keshi useMarketLatest bilan umumiy). */
export function useMarketLatestMany(bases: string[]) {
  return useQueries({
    queries: bases.map((base) => ({
      queryKey: ['market', 'latest', base],
      queryFn: () => fetchMarketLatest(base),
      staleTime: 30_000,
      refetchInterval: REFRESH_MS,
    })),
  })
}

export function useMarketHistory(base: string | null, item: string | null, days: number) {
  return useQuery({
    queryKey: ['market', 'history', base, item, days],
    queryFn: () => fetchMarketHistory(base!, item!, days),
    enabled: !!base && !!item,
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
    // Davr yoki item almashganda eski grafik xira holda turadi — sakrash yo'q
    placeholderData: keepPreviousData,
  })
}

export function useMarketTokens(enabled: boolean) {
  return useQuery({
    queryKey: ['market', 'tokens'],
    queryFn: fetchMarketTokens,
    enabled,
  })
}

export function useCreateMarketToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createMarketToken,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['market', 'tokens'] }),
  })
}

export function useRevokeMarketToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: revokeMarketToken,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['market', 'tokens'] }),
  })
}

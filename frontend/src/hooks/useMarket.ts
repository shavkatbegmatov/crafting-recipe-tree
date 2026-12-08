import { useMemo } from 'react'
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import type { HubBook } from '../utils/trade'
import {
  createMarketToken,
  fetchMarketBases,
  fetchMarketHistory,
  fetchMarketLatest,
  fetchMarketTokens,
  fetchMarketRecorders,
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

/**
 * Barcha hablarning oxirgi snapshoti `HubBook` ko'rinishida — savdo yo'llari va item narxlari
 * uchun. `enabled` false bo'lsa (mehmon) hech narsa so'ralmaydi.
 */
export function useMarketHubs(enabled: boolean) {
  const bases = useMarketBases(enabled)
  const ids = useMemo(() => (enabled ? (bases.data ?? []).map((b) => b.id) : []), [enabled, bases.data])
  const latest = useMarketLatestMany(ids)
  // useQueries har renderda yangi massiv qaytaradi — hablar faqat ma'lumot yangilanganda qayta quriladi
  const stamp = latest.map((q) => q.dataUpdatedAt).join(',')
  const hubs = useMemo<HubBook[]>(
    () => (enabled ? bases.data ?? [] : []).map((b, i) => ({
      id: b.id,
      name: b.name,
      capturedAt: latest[i]?.data?.capturedAt ?? b.lastCapturedAt,
      items: latest[i]?.data?.items ?? [],
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, bases.data, stamp],
  )
  return {
    bases,
    hubs,
    loading: bases.isLoading || latest.some((q) => q.isLoading),
    someFailed: latest.some((q) => q.isError),
  }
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

/** Admin: kim market ma'lumotini yuboradi (oxirgi 7 kun). */
export function useMarketRecorders(enabled: boolean) {
  return useQuery({
    queryKey: ['market', 'recorders'],
    queryFn: () => fetchMarketRecorders(7),
    enabled,
    staleTime: 30_000,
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

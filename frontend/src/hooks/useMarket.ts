import { useCallback, useEffect, useMemo, useRef } from 'react'
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import type { HubBook } from '../utils/trade'
import { laterIso } from '../utils/market'
import type { MarketBase, MarketLatest, MarketLiveUpdate } from '../api/market'
import {
  createMarketToken,
  fetchMarketBases,
  fetchMarketHistory,
  fetchMarketLatest,
  fetchMarketSnapshot,
  fetchMarketStats,
  fetchMarketTimeline,
  fetchMarketTokens,
  fetchMarketRecorders,
  revokeMarketToken,
} from '../api/market'

// Narx o'zgarganda WebSocket (`/topic/market`, useMarketLiveHandler) darhol xabar beradi;
// bu davriy so'rov — ulanish uzilgan paytlar uchun zaxira.
const REFRESH_MS = 60_000
const STATS_REFRESH_MS = 5 * 60_000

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
      // Yangilik — narx oxirgi marta tasdiqlangan vaqt (o'zgarmagan bo'lsa ham), snapshot vaqti emas
      capturedAt: laterIso(latest[i]?.data?.seenAt, latest[i]?.data?.capturedAt)
        ?? laterIso(b.lastSeenAt, b.lastCapturedAt),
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

/** Yangi narx kelganda so'rovlar shuncha kutib birga yangilanadi (bir nechta xabar ketma-ket kelsa). */
const LIVE_REFETCH_DELAY_MS = 1000

/**
 * `/topic/market` xabarini qayta ishlovchi funksiya. `seen` (narx o'zgarmagan) — keshdagi vaqt
 * joyida yangilanadi, so'rov yuborilmaydi; `snapshot` (yangi narx) — shu habning so'rovlari
 * qisqa kechikish bilan qayta olinadi.
 */
export function useMarketLiveHandler(): (update: MarketLiveUpdate) => void {
  const qc = useQueryClient()
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach((t) => clearTimeout(t))
      pending.clear()
    }
  }, [])

  return useCallback((u: MarketLiveUpdate) => {
    if (!u?.baseId) return
    qc.setQueryData<MarketBase[]>(['market', 'bases'], (list) => list?.map((b) => (b.id === u.baseId
      ? {
        ...b,
        lastSeenAt: laterIso(b.lastSeenAt, u.seenAt),
        lastCapturedAt: u.kind === 'snapshot' ? laterIso(b.lastCapturedAt, u.capturedAt) : b.lastCapturedAt,
      }
      : b)))

    const latestKey = ['market', 'latest', u.baseId]
    const cached = qc.getQueryData<MarketLatest>(latestKey)
    const sameSnapshot = u.kind === 'seen' && cached?.capturedAt && u.capturedAt
      && Date.parse(cached.capturedAt) === Date.parse(u.capturedAt)
    if (sameSnapshot) {
      qc.setQueryData<MarketLatest>(latestKey, (old) => old && { ...old, seenAt: laterIso(old.seenAt, u.seenAt) })
      return
    }
    if (u.kind === 'seen' && !cached) return

    // Yangi narx (yoki keshda boshqa snapshot) — shu hab qayta olinadi
    const prev = timers.current.get(u.baseId)
    if (prev) clearTimeout(prev)
    timers.current.set(u.baseId, setTimeout(() => {
      timers.current.delete(u.baseId)
      qc.invalidateQueries({ queryKey: latestKey })
      qc.invalidateQueries({ queryKey: ['market', 'history', u.baseId] })
      qc.invalidateQueries({ queryKey: ['market', 'timeline', u.baseId] })
      qc.invalidateQueries({ queryKey: ['market', 'bases'] })
    }, LIVE_REFETCH_DELAY_MS))
  }, [qc])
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

/**
 * Barcha hablarning `days` kundagi odatiy narxlari. Odatiy narx sekin o'zgaradi — jonli xabarda
 * qayta olinmaydi, 5 daqiqada bir yangilanadi (joriy narxlar useMarketHubs'dan keladi).
 */
export function useMarketStats(enabled: boolean, days: number) {
  return useQuery({
    queryKey: ['market', 'stats', days],
    queryFn: () => fetchMarketStats(days),
    enabled,
    staleTime: STATS_REFRESH_MS,
    refetchInterval: STATS_REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

/** Habning davrdagi snapshotlari — vaqt shkalasi; yangi snapshot kelganda jonli xabar yangilaydi. */
export function useMarketTimeline(base: string | null, days: number) {
  return useQuery({
    queryKey: ['market', 'timeline', base, days],
    queryFn: () => fetchMarketTimeline(base!, days),
    enabled: !!base,
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

/** O'tgan snapshot o'zgarmaydi — bir marta olinadi va keshda turadi. */
export function marketSnapshotQuery(id: number) {
  return {
    queryKey: ['market', 'snapshot', id] as const,
    queryFn: () => fetchMarketSnapshot(id),
    staleTime: Infinity,
    gcTime: 10 * 60_000,
  }
}

/** Tanlangan snapshot; boshqasiga o'tilganda eski narxlar yangisi kelguncha turadi (sakrash yo'q). */
export function useMarketSnapshot(id: number | null) {
  return useQuery({
    ...marketSnapshotQuery(id ?? 0),
    enabled: id != null,
    placeholderData: keepPreviousData,
  })
}

/** Qo'shni snapshotlarni oldindan yuklaydi — oldinga/orqaga o'tish va ijro darhol bo'lsin. */
export function usePrefetchSnapshots(ids: readonly (number | null | undefined)[]) {
  const qc = useQueryClient()
  const key = ids.filter((id): id is number => id != null).join(',')
  useEffect(() => {
    if (!key) return
    for (const id of key.split(',').map(Number)) qc.prefetchQuery(marketSnapshotQuery(id))
  }, [qc, key])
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

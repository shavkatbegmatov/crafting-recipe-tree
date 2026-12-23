import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import {
  fetchMapBots, fetchMapChunks, fetchMapHistory, fetchMapOverview, fetchMiningProfile, fetchOreBlocks,
} from '../api/map'
import { decodeBase64 } from '../utils/mapCells'
import type { ChunkBounds } from '../utils/mapView'
import { TILE, tileKey } from '../utils/mapView'

// Recorder xaritani o'yin ochiq turganda bir necha daqiqada bir yuboradi.
const REFRESH_MS = 60_000

export interface MapChunkCells {
  x: number
  y: number
  terrain: Uint8Array
  visible: Uint8Array
}

export interface MapTile {
  key: string
  tx: number
  ty: number
  chunks: MapChunkCells[]
  /** Ma'lumot olingan vaqt — tile rasmini qayta chizish kerakligini bilish uchun. */
  loadedAt: number
}

export function useMapOverview(enabled = true) {
  return useQuery({
    queryKey: ['map', 'overview'],
    queryFn: fetchMapOverview,
    enabled,
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
  })
}

async function loadTile(tx: number, ty: number, at: number | null): Promise<MapTile> {
  const raw = await fetchMapChunks(tx * TILE, ty * TILE, tx * TILE + TILE - 1, ty * TILE + TILE - 1, at)
  return {
    key: at == null ? tileKey(tx, ty) : `${tileKey(tx, ty)}@${at}`,
    tx,
    ty,
    chunks: raw.map((c) => ({ x: c.x, y: c.y, terrain: decodeBase64(c.terrain), visible: decodeBase64(c.visible) })),
    loadedAt: Date.now(),
  }
}

/** Yuklanadigan tile: `[tx, ty, at]`, `at` — tarixdagi versiya vaqti (ms), `null` — hozirgi holat. */
export type TileRequest = [number, number, number | null]

/**
 * Ko'rinayotgan tile'lar hujayralari. `version` (overview `updatedAt`) o'zgarsa — yangi ma'lumot
 * kelgan, hozirgi tile'lar qayta yuklanadi. Tarixdagi tile o'zgarmaydi — keshda qoladi.
 */
export function useMapTiles(tiles: TileRequest[], version: string | null) {
  return useQueries({
    queries: tiles.map(([tx, ty, at]) => ({
      queryKey: at == null ? ['map', 'tile', tx, ty, version] : ['map', 'tileAt', tx, ty, at],
      queryFn: () => loadTile(tx, ty, at),
      staleTime: Infinity,
      gcTime: 5 * 60_000,
      // yangilanayotganda (yoki boshqa paytga o'tganda) eski rasm o'chib-yonmasin — faqat shu tile'niki bo'lsa
      placeholderData: (prev: MapTile | undefined) => (prev?.tx === tx && prev?.ty === ty ? prev : undefined),
    })),
  })
}

// Tarix shkalasi uchun — xaritaning o'zidan siyrakroq: javob katta (7 kunda yuzlab KB), shkala
// ustunlariga daqiqalik yangilik shart emas, hozirgi xarita esa o'z so'rovi bilan yangilanadi.
const HISTORY_REFRESH_MS = 5 * 60_000

/** Xarita tarixi (vaqt shkalasi uchun). */
export function useMapHistory(hours: number, enabled = true) {
  return useQuery({
    queryKey: ['map', 'history', hours],
    queryFn: () => fetchMapHistory(hours),
    enabled,
    staleTime: 60_000,
    refetchInterval: HISTORY_REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

/** Bot shuncha hujayra siljimaguncha bloklar qayta so'ralmaydi — tartibni sahifa o'zi yangilaydi. */
const BLOCKS_STEP = 64

/** Jinsning butun bloklari `origin` ga eng yaqinidan; `query` — `null` bo'lsa so'ralmaydi. */
export function useOreBlocks(
  query: { rock: number; shape: string; origin: readonly [number, number]; area: ChunkBounds | null } | null,
) {
  const near = query?.origin.map((v) => Math.round(v / BLOCKS_STEP) * BLOCKS_STEP) ?? [0, 0]
  const area = query?.area ? { x0: query.area.x0, y0: query.area.y0, x1: query.area.x1, y1: query.area.y1 } : null
  return useQuery({
    queryKey: ['map', 'blocks', query?.rock, query?.shape, near[0], near[1], area],
    queryFn: () => fetchOreBlocks(query!.rock, query!.shape, near[0], near[1], area),
    enabled: query != null,
    staleTime: 30_000,
    refetchInterval: REFRESH_MS,
    // bot siljiganda ro'yxat o'chib-yonmasin; boshqa ruda yoki hudud — eskisi ko'rsatilmaydi
    placeholderData: (prev, last) => {
      const k = last?.queryKey
      return k?.[2] === query?.rock && k?.[3] === query?.shape
        && JSON.stringify(k?.[6]) === JSON.stringify(area) ? prev : undefined
    },
  })
}

// Ko'nikma yoki modul kamdan-kam o'zgaradi.
const MINING_REFRESH_MS = 5 * 60_000

/** Qazish ko'paytmalarim — hujayra oynasidagi to'liq hisob uchun. */
export function useMiningProfile(enabled = true) {
  return useQuery({
    queryKey: ['map', 'mining'],
    queryFn: fetchMiningProfile,
    enabled,
    staleTime: MINING_REFRESH_MS,
    refetchInterval: MINING_REFRESH_MS,
  })
}

// Recorder botlar yo'lini har daqiqada yuboradi.
const BOTS_REFRESH_MS = 30_000

/** Botlar va so'nggi `hours` soatdagi yo'li; davr almashganda eski yo'l o'chib-yonmasin. */
export function useMapBots(hours: number, enabled = true) {
  return useQuery({
    queryKey: ['map', 'bots', hours],
    queryFn: () => fetchMapBots(hours),
    enabled,
    staleTime: 15_000,
    refetchInterval: BOTS_REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

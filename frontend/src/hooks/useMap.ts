import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query'
import { fetchMapBots, fetchMapChunks, fetchMapOverview } from '../api/map'
import { decodeBase64 } from '../utils/mapCells'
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

async function loadTile(tx: number, ty: number): Promise<MapTile> {
  const raw = await fetchMapChunks(tx * TILE, ty * TILE, tx * TILE + TILE - 1, ty * TILE + TILE - 1)
  return {
    key: tileKey(tx, ty),
    tx,
    ty,
    chunks: raw.map((c) => ({ x: c.x, y: c.y, terrain: decodeBase64(c.terrain), visible: decodeBase64(c.visible) })),
    loadedAt: Date.now(),
  }
}

/**
 * Ko'rinayotgan tile'lar hujayralari. `version` (overview `updatedAt`) o'zgarsa — yangi ma'lumot
 * kelgan, tile'lar qayta yuklanadi.
 */
export function useMapTiles(tiles: [number, number][], version: string | null) {
  return useQueries({
    queries: tiles.map(([tx, ty]) => ({
      queryKey: ['map', 'tile', tx, ty, version],
      queryFn: () => loadTile(tx, ty),
      staleTime: Infinity,
      gcTime: 5 * 60_000,
      // yangilanayotganda eski rasm o'chib-yonmasin (faqat shu tile'niki bo'lsa)
      placeholderData: (prev: MapTile | undefined) => (prev?.key === tileKey(tx, ty) ? prev : undefined),
    })),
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

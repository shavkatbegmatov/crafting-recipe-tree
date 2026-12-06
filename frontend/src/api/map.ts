import client from './client'

/**
 * Xaritaning umumiy ko'rinishi. Har chunk — `[x, y, dominant, explored, rocks]`:
 * chunk koordinatasi, eng ko'p jins kodi, ochilgan ulush (%) va jinslar bit maskasi
 * (bit = kod - 14).
 */
export interface MapOverview {
  chunkSize: number
  updatedAt: string | null
  chunks: [number, number, number, number, number][]
}

/** Bitta chunk hujayralari (base64): `terrain` — geologiya, `visible` — o'yinchi ko'rgan qatlam. */
export interface MapChunkRaw {
  x: number
  y: number
  terrain: string
  visible: string
  capturedAt: string
}

export async function fetchMapOverview(): Promise<MapOverview> {
  const { data } = await client.get('/market/map/overview')
  return data
}

/** Chunk koordinatalarida, chegaralar kiradi; hudud 400 chunk'dan oshmasin. */
export async function fetchMapChunks(x0: number, y0: number, x1: number, y1: number): Promise<MapChunkRaw[]> {
  const { data } = await client.get('/market/map/chunks', { params: { x0, y0, x1, y1 } })
  return data
}

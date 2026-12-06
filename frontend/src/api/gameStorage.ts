import client from './client'

/** O'yindagi bazaning ombori — recorder o'yin trafigidan yuborgan oxirgi holat. */
export interface GameStorageItem {
  code: string
  /** kg; dona itemda ({@link pieces}) — dona soni. */
  amountKg: number
  /** O'yinda dona bilan sanaladi (bloklar, modullar). */
  pieces: boolean
  /** Joriy versiyadagi saytdagi item (o'yin kodi bo'yicha); katalogda bo'lmasa null. */
  itemId: number | null
  name: string | null
  nameUz: string | null
  nameEn: string | null
  nameUzCyr: string | null
  imageUrl: string | null
}

export interface GameStorage {
  baseId: string
  baseName: string | null
  /** Uy bazasi — inventar shu ombordan avtomatik yangilanadi. */
  home: boolean
  capturedAt: string
  items: GameStorageItem[]
}

export async function fetchGameStorage(): Promise<GameStorage[]> {
  const { data } = await client.get('/inventory/game-storage')
  return data
}

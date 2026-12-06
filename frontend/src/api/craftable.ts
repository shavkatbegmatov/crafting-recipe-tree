import client from './client'

export interface MaterialEntry {
  itemId: number
  quantity: number
}

export interface MissingMaterial {
  itemId: number
  name: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  required: number
  have: number
}

export interface CraftableItem {
  resultItemId: number
  resultItemName: string
  resultItemNameUz: string
  resultItemNameEn: string
  resultItemNameUzCyr: string
  categoryCode: string
  imageUrl: string | null
  /** Natija item o'yinda bormi; false — hali chiqmagan (backend bunday itemlarni oxiriga qo'yadi). */
  inGame?: boolean
  /** Natija o'yinda dona bilan sanaladimi (aks holda kg) — maxCraftable birligi; null — noma'lum (o'yin kodi yo'q). */
  pieces?: boolean | null
  maxCraftable: number
  fullyCraftable: boolean
  /** 0..1 — o'rtacha tayyorlik darajasi (har ingredient bo'yicha have/required). */
  completeness: number
  /** Retseptdagi jami ingredient turlari soni. */
  totalIngredients: number
  /** Yetishmayotgan ingredient turlari soni. */
  missingCount: number
  missing: MissingMaterial[]
}

export async function searchCraftable(materials: MaterialEntry[], version?: string): Promise<CraftableItem[]> {
  const { data } = await client.post('/recipes/search-craftable', {
    materials,
    gameVersion: version,
  })
  return data
}

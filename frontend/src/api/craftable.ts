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
  /**
   * Bevosita yasab bo'lmasa: oraliq itemlarni ham materiallardan yasab, nechta yasash mumkin
   * (bulk craft yechimi bilan bir xil). 0 — oraliqlar orqali ham yetmaydi.
   */
  chainCraftable?: number
  /** 1 birlik uchun avval yasaladigan oraliq itemlar — avval yasalishi kerakligi birinchi. */
  intermediates?: ItemAmount[]
  /**
   * Oraliqlar orqali ham yasab bo'lmasa: 1 birlik uchun aslida yetmaydigan xomashyo (oraliq
   * itemlar yasab olinadi deb). Bevosita yoki oraliqlar orqali yasaladigan itemda bo'sh.
   */
  rawShortfall?: ItemAmount[]
}

export interface ItemAmount {
  itemId: number
  name: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  quantity: number
  /** Dona bilan sanaladimi (aks holda kg); null — noma'lum. */
  pieces?: boolean | null
}

/** Nechta xil narsa yetmaydi: aslida yetmaydigan xomashyo (bo'lsa), aks holda retseptdagi ingredientlar. */
export const shortCount = (c: CraftableItem) => (c.rawShortfall?.length ? c.rawShortfall.length : c.missingCount)

/** Bevosita yasab bo'lmaydi, lekin oraliq itemlarni ham yasab — bo'ladi. */
export const isChainCraftable = (c: CraftableItem) => !c.fullyCraftable && (c.chainCraftable ?? 0) > 0

export async function searchCraftable(materials: MaterialEntry[], version?: string): Promise<CraftableItem[]> {
  const { data } = await client.post('/recipes/search-craftable', {
    materials,
    gameVersion: version,
  })
  return data
}

export interface Category {
  id: number
  code: string
  nameRu: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  color: string
  icon: string
  sortOrder: number
}

export interface Tag {
  id: number
  code: string
  nameRu: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  color: string
  sortOrder: number
}

export interface CraftItem {
  id: number
  name: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  description: string | null
  descriptionUz: string | null
  descriptionEn: string | null
  descriptionUzCyr: string | null
  categoryCode: string
  categoryNameRu: string
  categoryNameUz: string
  categoryNameEn: string
  categoryNameUzCyr: string
  craftTimeSeconds: number
  imageUrl: string | null
  /** O'yindagi kodi (ItemType nomi, masalan "MeteoricIron"); bo'lmasa null. */
  gameCode?: string | null
  /** O'yinda dona bilan sanaladi (bloklar, modullar); aks holda kg. */
  pieces?: boolean
  /** O'yinda bormi; false — qoidalarda bor, lekin hali chiqmagan. Eski javoblarda yo'q — bor deb olinadi. */
  inGame?: boolean
  tags?: Tag[]
  ingredients?: RecipeIngredient[]
}

export interface RecipeIngredient {
  ingredientItemId: number
  ingredientName: string
  ingredientNameUz: string
  ingredientNameEn: string
  ingredientNameUzCyr: string
  ingredientCategory: string
  ingredientImageUrl: string | null
  quantity: number
}

export interface RecipeTreeNode {
  id: number
  name: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  category: string
  craftTimeSeconds: number
  imageUrl: string | null
  quantity: number
  children: RecipeTreeNode[]
}

export interface RawMaterialEntry {
  id: number
  name: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
  categoryCode: string
  imageUrl: string | null
  totalQuantity: number
}

export interface RawTotal {
  itemId: number
  itemName: string
  itemNameUz: string
  itemNameEn: string
  itemNameUzCyr: string
  totalCraftTimeSeconds: number
  rawMaterials: RawMaterialEntry[]
}

export interface UsedIn {
  itemId: number
  itemName: string
  itemNameUz: string
  itemNameEn: string
  itemNameUzCyr: string
  categoryCode: string
  imageUrl: string | null
  /** Natija item o'yinda bormi; false — hali chiqmagan. */
  inGame?: boolean
  quantity: number
}

export type CategoryCode = 'RAW' | 'MATERIAL' | 'ITEM' | 'MODULE'

export interface GameVersion {
  id: number
  version: string
  releasedAt: string
  notes: string | null
  isCurrent: boolean
  createdAt: string
  updatedAt: string
}

export interface RecipeIngredientView {
  ingredientItemId: number
  ingredientName: string
  ingredientNameUz: string
  ingredientNameEn: string
  ingredientNameUzCyr: string
  ingredientCategory: string
  ingredientImageUrl: string | null
  quantity: number
}

export interface Recipe {
  id: number
  resultItemId: number
  resultItemName: string
  gameVersion: string
  gameVersionId: number
  craftTimeSeconds: number
  notes: string | null
  createdByUsername: string | null
  createdAt: string
  updatedAt: string
  ingredients: RecipeIngredientView[]
}

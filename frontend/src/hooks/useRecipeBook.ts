import { useQuery } from '@tanstack/react-query'
import { fetchRecipeBook } from '../api/recipes'
import { useGameVersion } from '../contexts/GameVersionContext'

/** Tanlangan versiyaning barcha retseptlari (itemlar kabi versiyaga bog'langan). */
export function useRecipeBook(enabled = true) {
  const { effectiveVersion } = useGameVersion()
  return useQuery({
    queryKey: ['recipeBook', effectiveVersion],
    queryFn: () => fetchRecipeBook(effectiveVersion ?? undefined),
    enabled,
    staleTime: 60_000,
  })
}

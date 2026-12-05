import { useQuery } from '@tanstack/react-query'
import { fetchGameStorage } from '../api/gameStorage'

/** O'yindagi baza omborlarim (recorder ulangan bo'lsa). */
export function useGameStorage(enabled = true) {
  return useQuery({
    queryKey: ['game-storage'],
    queryFn: fetchGameStorage,
    enabled,
    staleTime: 30_000,
  })
}

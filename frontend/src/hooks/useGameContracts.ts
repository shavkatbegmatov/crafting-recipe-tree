import { useQuery } from '@tanstack/react-query'
import { fetchGameContracts } from '../api/gameContracts'

/**
 * O'yindagi kontraktlarim (recorder ulangan bo'lsa). `live` — sahifa ochiq turganda o'yindagi
 * topshirishlar o'zi ko'rinib borsin (yashirin tabda so'rov ketmaydi).
 */
export function useGameContracts(enabled = true, live = false) {
  return useQuery({
    queryKey: ['game-contracts'],
    queryFn: fetchGameContracts,
    enabled,
    staleTime: 15_000,
    refetchInterval: live ? 20_000 : false,
  })
}

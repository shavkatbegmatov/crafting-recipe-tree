import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createContract,
  deleteContract,
  fetchContracts,
  updateContract,
  type Contract,
  type SaveContractPayload,
} from '../api/contracts'
import { useGameVersion } from '../contexts/GameVersionContext'

/** Mening kontraktlarim (joriy o'yin versiyasi bo'yicha). */
export function useContracts(enabled = true) {
  const { effectiveVersion } = useGameVersion()
  return useQuery({
    queryKey: ['contracts', effectiveVersion],
    queryFn: () => fetchContracts(effectiveVersion ?? undefined),
    enabled,
    staleTime: 30_000,
  })
}

/** Ro'yxat keshida bitta kontraktni almashtiradi (qayta yuklamasdan). */
function useReplaceInCache() {
  const qc = useQueryClient()
  const { effectiveVersion } = useGameVersion()
  return (updated: Contract) =>
    qc.setQueryData<Contract[]>(['contracts', effectiveVersion], (old) =>
      old?.map((c) => (c.id === updated.id ? updated : c)),
    )
}

export function useCreateContract() {
  const qc = useQueryClient()
  const { effectiveVersion } = useGameVersion()
  return useMutation({
    mutationFn: (payload: SaveContractPayload) => createContract(payload, effectiveVersion ?? undefined),
    // Yangi kontrakt joyi (muddat bo'yicha) serverda hisoblanadi — ro'yxatni qayta olamiz.
    onSuccess: () => qc.invalidateQueries({ queryKey: ['contracts'] }),
  })
}

export function useUpdateContract() {
  const qc = useQueryClient()
  const replace = useReplaceInCache()
  return useMutation({
    /** {@code reorder}: tahrirlashda muddat o'zgargan bo'lishi mumkin — tartib uchun ro'yxatni qayta olamiz. */
    mutationFn: ({ id, payload }: { id: number; payload: SaveContractPayload; reorder?: boolean }) =>
      updateContract(id, payload),
    onSuccess: (updated, { reorder }) => {
      replace(updated)
      if (reorder) qc.invalidateQueries({ queryKey: ['contracts'] })
    },
  })
}

export function useDeleteContract() {
  const qc = useQueryClient()
  const { effectiveVersion } = useGameVersion()
  return useMutation({
    mutationFn: (id: number) => deleteContract(id),
    onSuccess: (_, id) =>
      qc.setQueryData<Contract[]>(['contracts', effectiveVersion], (old) => old?.filter((c) => c.id !== id)),
  })
}

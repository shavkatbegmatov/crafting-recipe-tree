import { useCallback, useMemo } from 'react'
import type { CraftItem } from '../api/types'
import { humanizeCode } from '../utils/market'
import { useItems } from './useItems'
import { useLocalizedField } from './useLanguage'

/** O'yin kodi bo'yicha item yorlig'i: nom sayt tilida va rasm. */
export interface ItemLabel {
  name: string
  imageUrl: string | null
}

/**
 * O'yin kodlarini (Chalcopyrite, Water, …) katalogdagi itemga aylantiradi: nom sayt tilida,
 * katalogda bo'lmasa — kodning so'zlarga ajratilgan ko'rinishi. Xarita, sputniklar va qidiruvda
 * minerallar bir xil nom bilan chiqishi uchun.
 */
export function useItemLabels() {
  const { data } = useItems()
  const { getField } = useLocalizedField()

  const itemByCode = useMemo(() => {
    const m = new Map<string, CraftItem>()
    for (const it of data ?? []) {
      if (it.gameCode) m.set(it.gameCode.toLowerCase(), it)
    }
    return m
  }, [data])

  const itemLabel = useCallback((code: string): ItemLabel => {
    const it = itemByCode.get(code.toLowerCase())
    return {
      name: (it && (getField(it, 'name') || it.name)) || humanizeCode(code),
      imageUrl: it?.imageUrl ?? null,
    }
  }, [itemByCode, getField])

  const itemName = useCallback((code: string) => itemLabel(code).name, [itemLabel])

  return { itemByCode, itemLabel, itemName }
}

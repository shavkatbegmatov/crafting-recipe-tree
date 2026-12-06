import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import CraftableResultCard from './CraftableResultCard'
import type { CraftableItem } from '../../api/craftable'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const item = (pieces: boolean | null | undefined): CraftableItem => ({
  resultItemId: 1, resultItemName: 'Plastic', resultItemNameUz: 'Plastic', resultItemNameEn: 'Plastic',
  resultItemNameUzCyr: 'Plastic', categoryCode: 'MATERIAL', imageUrl: null, inGame: true, pieces,
  maxCraftable: 2310, fullyCraftable: true, completeness: 1, totalIngredients: 2, missingCount: 0, missing: [],
})

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const badge = (pieces: boolean | null | undefined) => {
  act(() => root.render(<CraftableResultCard item={item(pieces)} categoryColor="#888" />))
  // To'liq yasaladigan nishoni (yashil)
  return host.querySelector('span[class*="bg-green-500"]')?.textContent
}

describe('CraftableResultCard — yasaladigan miqdor birligi', () => {
  it('kg itemda — кг, dona itemda — шт.', () => {
    expect(badge(false)).toBe('2310 кг')
    expect(badge(true)).toBe('2310 шт.')
  })

  it('birlik noma\'lum (o\'yin kodi yo\'q yoki eski backend) — avvalgidek шт.', () => {
    expect(badge(null)).toBe('2310 шт.')
    expect(badge(undefined)).toBe('2310 шт.')
  })
})

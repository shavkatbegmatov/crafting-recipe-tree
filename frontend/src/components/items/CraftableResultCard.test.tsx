import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import CraftableResultCard from './CraftableResultCard'
import type { CraftableItem } from '../../api/craftable'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const item = (pieces: boolean | null | undefined, extra: Partial<CraftableItem> = {}): CraftableItem => ({
  resultItemId: 1, resultItemName: 'Plastic', resultItemNameUz: 'Plastic', resultItemNameEn: 'Plastic',
  resultItemNameUzCyr: 'Plastic', categoryCode: 'MATERIAL', imageUrl: null, inGame: true, pieces,
  maxCraftable: 2310, fullyCraftable: true, completeness: 1, totalIngredients: 2, missingCount: 0, missing: [],
  ...extra,
})

const render = (c: CraftableItem) =>
  act(() =>
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <CraftableResultCard item={c} categoryColor="#888" />
      </MemoryRouter>,
    ),
  )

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
  render(item(pieces))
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

describe('CraftableResultCard — oraliq itemlar orqali', () => {
  const chainItem = item(true, {
    resultItemName: 'Hyper Cap', resultItemId: 7, maxCraftable: 0, fullyCraftable: false, completeness: 0.5,
    missingCount: 1,
    missing: [{ itemId: 2, name: 'Electronics', nameUz: 'Electronics', nameEn: 'Electronics', nameUzCyr: 'Electronics', required: 10, have: 0 }],
    chainCraftable: 131,
    intermediates: [
      { itemId: 5, name: 'Chemicals', nameUz: 'Chemicals', nameEn: 'Chemicals', nameUzCyr: 'Chemicals', quantity: 2.5, pieces: false },
      { itemId: 2, name: 'Electronics', nameUz: 'Electronics', nameEn: 'Electronics', nameUzCyr: 'Electronics', quantity: 10, pieces: true },
    ],
  })

  it("nechta yasash mumkinligi va avval nima yasalishi; yetishmayotganlar ro'yxati yo'q", () => {
    render(chainItem)
    const text = (host.textContent ?? '').replace(/\s+/g, ' ')
    expect(host.querySelector('span[class*="bg-dark-gold"]')?.textContent).toBe('131 шт.')
    expect(text).toContain('Сначала скрафтить (на 1 шт):')
    expect(text).toContain('Chemicals— 2,5 кг')
    expect(text).toContain('Electronics— 10 шт')
    // Progress bari va "нужно/есть" ko'rsatilmaydi
    expect(text).not.toContain('нужно')
    expect(text).not.toContain('%')
  })

  it('nomlar item sahifasiga havola', () => {
    render(chainItem)
    const hrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/items/7', '/items/5', '/items/2'])
  })
})

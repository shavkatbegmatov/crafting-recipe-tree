import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import NotInGameBadge from './NotInGameBadge'
import CraftableResultCard from '../items/CraftableResultCard'
import type { CraftableItem } from '../../api/craftable'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

// Kartadagi nom item sahifasiga havola — router kerak
const render = (node: React.ReactNode) =>
  act(() => root.render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{node}</MemoryRouter>))

const craftable = (inGame?: boolean): CraftableItem => ({
  resultItemId: 249,
  resultItemName: 'Электроосмотик',
  resultItemNameUz: 'Electro Osmotic',
  resultItemNameEn: 'Electro Osmotic',
  resultItemNameUzCyr: 'Electro Osmotic',
  categoryCode: 'MODULE',
  imageUrl: null,
  ...(inGame === undefined ? {} : { inGame }),
  maxCraftable: 3,
  fullyCraftable: true,
  completeness: 1,
  totalIngredients: 1,
  missingCount: 0,
  missing: [],
})

describe('NotInGameBadge', () => {
  it('yorliq va izohni joriy tilda ko\'rsatadi', () => {
    render(<NotInGameBadge />)
    const badge = host.querySelector('span')!
    expect(badge.textContent).toBe('Not in game yet')
    expect(badge.getAttribute('title')).toContain('not released yet')
  })

  it('ruscha yorliq', async () => {
    await i18n.changeLanguage('ru')
    render(<NotInGameBadge size="md" />)
    expect(host.textContent).toBe('Ещё нет в игре')
  })

  it('iconOnly: matn yo\'q, lekin ekran o\'quvchi va tooltip uchun nomi bor', () => {
    render(<NotInGameBadge iconOnly />)
    const icon = host.querySelector('[role="img"]')!
    expect(host.textContent).toBe('')
    expect(icon.getAttribute('aria-label')).toBe('Not in game yet')
    expect(icon.getAttribute('title')).toContain('Not in game yet')
  })
})

describe('CraftableResultCard', () => {
  it('chiqmagan itemda belgi ko\'rinadi', () => {
    render(<CraftableResultCard item={craftable(false)} categoryColor="#888" />)
    expect(host.textContent).toContain('Not in game yet')
  })

  it('o\'yindagi va eski javobdagi (belgisiz) itemda belgi yo\'q', () => {
    render(<CraftableResultCard item={craftable(true)} categoryColor="#888" />)
    expect(host.textContent).not.toContain('Not in game yet')
    render(<CraftableResultCard item={craftable()} categoryColor="#888" />)
    expect(host.textContent).not.toContain('Not in game yet')
  })
})

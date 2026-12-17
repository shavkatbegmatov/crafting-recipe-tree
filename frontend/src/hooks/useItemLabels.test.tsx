import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../i18n'
import { useItemLabels } from './useItemLabels'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('./useItems', () => ({
  useItems: () => ({
    data: [
      {
        id: 168,
        name: 'Медная руда',
        nameUz: null,
        nameEn: 'Chalcopyrite',
        nameUzCyr: null,
        gameCode: 'Chalcopyrite',
        imageUrl: '/uploads/chalcopyrite.png',
      },
      { id: 1, name: 'Без кода', nameUz: null, nameEn: null, nameUzCyr: null, gameCode: null, imageUrl: null },
    ],
  }),
}))

let host: HTMLDivElement
let root: Root
let labels: ReturnType<typeof useItemLabels>

function Probe() {
  labels = useItemLabels()
  return null
}

async function renderIn(lang: string) {
  await act(async () => {
    await i18n.changeLanguage(lang)
  })
  await act(async () => {
    root.render(<Probe />)
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('useItemLabels', () => {
  it('o\'yin kodini katalogdagi nomga sayt tilida aylantiradi', async () => {
    await renderIn('ru')
    expect(labels.itemName('Chalcopyrite')).toBe('Медная руда')
    expect(labels.itemName('chalcopyrite')).toBe('Медная руда')
    expect(labels.itemLabel('Chalcopyrite').imageUrl).toBe('/uploads/chalcopyrite.png')

    await renderIn('en')
    expect(labels.itemName('Chalcopyrite')).toBe('Chalcopyrite')

    // o'zbekcha nom bo'lmasa — asosiy (ruscha) nom
    await renderIn('uz')
    expect(labels.itemName('Chalcopyrite')).toBe('Медная руда')
  })

  it('katalogda yo\'q kodni so\'zlarga ajratadi', async () => {
    await renderIn('ru')
    expect(labels.itemName('NobleGases')).toBe('Noble Gases')
    expect(labels.itemLabel('NobleGases').imageUrl).toBeNull()
  })
})

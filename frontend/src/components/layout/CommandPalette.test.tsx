import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import i18n from '../../i18n'
import CommandPalette from './CommandPalette'
import { readRecentCommandIds } from '../../utils/commandSearch'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockAuthState = { isAdmin: false, isSuperAdmin: false }

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, username: 'tester', displayName: 'Tester', role: mockAuthState.isAdmin ? 'ADMIN' : 'USER' },
    ...mockAuthState,
  }),
}))

vi.mock('../../hooks/useItems', () => ({
  useItems: () => ({
    data: [
      {
        id: 7,
        name: 'Тормозная секция',
        nameUz: 'Tormoz seksiyasi',
        nameEn: 'Brake Section',
        nameUzCyr: 'Тормоз секцияси',
        description: null,
        descriptionUz: null,
        descriptionEn: null,
        descriptionUzCyr: null,
        categoryCode: 'mechanics',
        categoryNameRu: 'Механика',
        categoryNameUz: 'Mexanika',
        categoryNameEn: 'Mechanics',
        categoryNameUzCyr: 'Механика',
        craftTimeSeconds: 10,
        imageUrl: null,
        gameCode: 'BrakeSection',
      },
      {
        id: 8,
        name: 'Лёд',
        nameUz: 'Muz',
        nameEn: 'Water Ice',
        nameUzCyr: 'Муз',
        description: null,
        descriptionUz: null,
        descriptionEn: null,
        descriptionUzCyr: null,
        categoryCode: 'raw',
        categoryNameRu: 'Базовый ресурс',
        categoryNameUz: 'Boshlangich resurs',
        categoryNameEn: 'Raw',
        categoryNameUzCyr: 'Бошлангич ресурс',
        craftTimeSeconds: 0,
        imageUrl: null,
        gameCode: 'Water',
      },
    ],
  }),
  useCategories: () => ({
    data: [
      {
        id: 1,
        code: 'mechanics',
        nameRu: 'Механика',
        nameUz: 'Mexanika',
        nameEn: 'Mechanics',
        nameUzCyr: 'Механика',
        color: '#e8c878',
        icon: 'cog',
        sortOrder: 1,
      },
    ],
  }),
}))

vi.mock('../../hooks/useMarket', () => ({
  useMarketBases: (enabled: boolean) => ({
    data: enabled
      ? [{ id: 'dia', name: 'Хаб Диа', snapshotCount: 10, lastCapturedAt: new Date().toISOString() }]
      : undefined,
  }),
}))

vi.mock('../../hooks/useContracts', () => ({
  useContracts: (enabled: boolean) => ({
    data: enabled
      ? [{
          id: 42,
          corporation: 'MAREX',
          title: 'Доставка секций',
          project: 'P-1',
          referenceCode: 'C-42',
          reward: 5000,
          deadline: null,
          notes: null,
          completed: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          requirements: [],
        }]
      : undefined,
  }),
}))

vi.mock('../../hooks/useGameContracts', () => ({
  useGameContracts: (enabled: boolean) => ({
    data: enabled
      ? {
          active: [{
            instanceId: 'g1',
            stage: {
              company: 'Valtera',
              templateName: { name: 'Заливка фундамента', nameUz: 'Poydevor quyish', nameEn: 'Pour Foundation', nameUzCyr: 'Пойдевор қуйиш' },
              projectName: { name: 'Солнечная ферма', nameUz: 'Quyosh fermasi', nameEn: 'Solar Farm', nameUzCyr: 'Қуёш фермаси' },
            },
          }],
        }
      : undefined,
  }),
}))

vi.mock('../../hooks/useMap', () => ({
  useMapBots: (_hours: number, enabled: boolean) => ({
    data: enabled
      ? {
          from: new Date().toISOString(),
          bots: [{
            id: 'bot-1',
            name: 'Miner Alpha',
            lastSeenAt: new Date().toISOString(),
            lastX: 300,
            lastY: 200,
            points: [],
            telemetry: null,
          }],
        }
      : undefined,
  }),
}))

function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="loc">{loc.pathname + loc.search}</div>
}

function Harness({ initialOpen = false }: { initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen)
  return (
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
      <CommandPalette open={open} onOpenChange={setOpen} />
    </MemoryRouter>
  )
}

let host: HTMLDivElement
let root: Root

beforeEach(async () => {
  mockAuthState.isAdmin = false
  mockAuthState.isSuperAdmin = false
  localStorage.clear()
  await i18n.changeLanguage('ru')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('CommandPalette', () => {
  it('Ctrl+K (ruscha layout ham) orqali ochiladi va Escape bilan yopiladi', async () => {
    await act(async () => {
      root.render(<Harness />)
    })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { ctrlKey: true, code: 'KeyK', key: 'л', bubbles: true }))
    })
    const dialog = document.body.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()

    const input = dialog!.querySelector('input') as HTMLInputElement
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('itemlar, hablar, kontraktlar, yo\'ldoshlar (mineral bo\'yicha) va botlarni topadi', async () => {
    await act(async () => {
      root.render(<Harness initialOpen />)
    })
    const input = document.body.querySelector('[role="dialog"] input') as HTMLInputElement

    await setInputValue(input, 'Zircon')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Корда')

    // mineral katalogdagi (sayt tilidagi) nomi bilan ham topiladi va izohda shu nom chiqadi
    await setInputValue(input, 'Лёд')
    const karpo = [...document.body.querySelectorAll('[role="dialog"] button')]
      .find((b) => b.textContent?.includes('Карпо'))
    expect(karpo?.textContent).toContain('Лёд')
    expect(karpo?.textContent).not.toContain('Water')

    await setInputValue(input, 'Miner Alpha')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Miner Alpha')

    await setInputValue(input, 'Диа')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Хаб Диа')

    await setInputValue(input, 'MAREX')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Доставка секций')

    // O'yindagi kontrakt — istalgan tildagi nomi bilan
    await setInputValue(input, 'Pour Foundation')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Заливка фундамента')
  })

  it('Enter bilan item sahifasiga o\'tadi va yaqinda ochilganlarga yozadi', async () => {
    await act(async () => {
      root.render(<Harness initialOpen />)
    })
    const input = document.body.querySelector('[role="dialog"] input') as HTMLInputElement
    await setInputValue(input, 'Тормозная')

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })

    expect(host.querySelector('[data-testid="loc"]')?.textContent).toBe('/items/7')
    expect(readRecentCommandIds()[0]).toBe('item:7')
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('Shift+Enter yoki market tugmasi bilan item marketiga o\'tadi', async () => {
    await act(async () => {
      root.render(<Harness initialOpen />)
    })
    const input = document.body.querySelector('[role="dialog"] input') as HTMLInputElement
    await setInputValue(input, 'Тормозная')

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }))
    })

    expect(host.querySelector('[data-testid="loc"]')?.textContent).toBe('/market?item=BrakeSection')
  })

  it('admin sahifalari faqat admin rolida chiqadi', async () => {
    await act(async () => {
      root.render(<Harness initialOpen />)
    })
    let input = document.body.querySelector('[role="dialog"] input') as HTMLInputElement
    await setInputValue(input, 'Статистика')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).not.toContain('Статистика')

    act(() => root.unmount())
    mockAuthState.isAdmin = true
    root = createRoot(host)
    await act(async () => {
      root.render(<Harness initialOpen />)
    })
    input = document.body.querySelector('[role="dialog"] input') as HTMLInputElement
    await setInputValue(input, 'Статистика')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain('Статистика')
  })

  it('boshqa menyu ochilganda (app:menu-open) yopiladi', async () => {
    await act(async () => {
      root.render(<Harness initialOpen />)
    })
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()

    await act(async () => {
      window.dispatchEvent(new CustomEvent('app:menu-open', { detail: 'user' }))
    })
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import NotificationsPage from './NotificationsPage'
import type { AppNotification } from '../api/notifications'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockMarkRead = vi.fn()
const mockMarkAll = vi.fn()
const lastQueryOpts: { types?: string[]; unreadOnly?: boolean; page?: number } = {}

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, username: 'pilot' }, layoutWidth: 'CENTERED' }),
}))

const NOTIFS: AppNotification[] = [
  {
    id: 1,
    type: 'ORDER_FILLED',
    actorUsername: null,
    link: '/trade?mode=history',
    params: JSON.stringify({
      baseId: 'dia',
      hub: 'Хаб «Диа»',
      count: 2,
      cashback: 12.5,
      balance: 114693.29,
      fills: [
        { code: 'Water', name: 'Вода', side: 'ask', filledQty: 500, price: 15.99, total: 7995, pieces: false, exact: true },
        { code: 'Drill', name: 'Бур', side: 'bid', filledQty: 2, price: 1500, total: 3000, pieces: true, exact: true },
      ],
    }),
    read: false,
    createdAt: '2026-12-16T00:15:00Z',
  },
]

vi.mock('../hooks/useNotifications', () => ({
  useNotifications: (page: number, _size: number, _enabled: boolean, opts?: { types?: string[]; unreadOnly?: boolean }) => {
    lastQueryOpts.page = page
    lastQueryOpts.types = opts?.types
    lastQueryOpts.unreadOnly = opts?.unreadOnly
    return {
      data: { content: NOTIFS, page: 0, size: 25, totalElements: 1, totalPages: 1 },
      isLoading: false,
      isError: false,
    }
  },
  useUnreadCount: () => ({ data: 1 }),
  useMarkNotificationRead: () => ({ mutate: mockMarkRead, isPending: false }),
  useMarkAllNotificationsRead: () => ({ mutate: mockMarkAll, isPending: false }),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  mockMarkRead.mockReset()
  mockMarkAll.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('NotificationsPage', () => {
  it('batafsil bildirishnomalar, tur/o\'qilmagan filtrlar va mark-read ishlaydi', () => {
    act(() => {
      root.render(
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <NotificationsPage />
        </MemoryRouter>,
      )
    })

    const cards = host.querySelectorAll('[data-testid="notification-card"]')
    expect(cards).toHaveLength(1)
    const cardText = (cards[0].textContent ?? '').replace(/\s/g, ' ')
    expect(cardText).toContain('Продано Вода: 500 кг × 15,99 ₣ = 7 995 ₣')
    expect(cardText).toContain('Куплено Бур: 2 шт × 1 500 ₣ = 3 000 ₣')
    expect(cardText).toContain('Кэшбэк: +12,50 ₣')
    expect(cardText).toContain('Баланс: 114 693 ₣')

    // Filtr: Bitimlar va faqat o'qilmagan
    const dealsChip = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Сделки и баланс')!
    act(() => dealsChip.click())
    expect(lastQueryOpts.types).toEqual(['ORDER_FILLED', 'WALLET_INCOME'])

    const unreadChip = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Только непрочитанные')!
    act(() => unreadChip.click())
    expect(lastQueryOpts.unreadOnly).toBe(true)

    // Kartani bosish -> markRead
    act(() => (cards[0] as HTMLElement).click())
    expect(mockMarkRead).toHaveBeenCalledWith(1)
  })
})

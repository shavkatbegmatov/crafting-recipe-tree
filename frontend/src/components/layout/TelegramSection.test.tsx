import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import TelegramSection from './TelegramSection'
import type { TelegramStatus } from '../../api/telegram'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  user: { id: 1, username: 'pilot' } as unknown,
  status: null as unknown,
  fetches: 0,
}))

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('../../api/telegram', () => ({
  fetchTelegramStatus: () => {
    state.fetches++
    return Promise.resolve(state.status)
  },
  createTelegramLink: vi.fn(),
  setTelegramLang: vi.fn(() => new Promise(() => {})),
  unlinkTelegram: vi.fn(),
  sendTelegramTest: vi.fn(),
}))
vi.mock('../../utils/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

const status = (over: Partial<TelegramStatus>): TelegramStatus => ({
  enabled: true, linked: false, username: null, firstName: null, lang: null, linkedAt: null, ...over,
})

let root: Root
let host: HTMLDivElement
let qc: QueryClient

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.user = { id: 1, username: 'pilot' }
  state.fetches = 0
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function render() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <TelegramSection />
      </QueryClientProvider>,
    )
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

describe('TelegramSection (profil menyusi)', () => {
  it('bot sozlangan — sarlavha, ulash tugmasi va izoh; holat bir marta so\'raladi', async () => {
    state.status = status({})
    await render()

    expect(host.textContent).toContain('Telegram notifications')
    expect(host.textContent).toContain('Connect Telegram')
    expect(host.textContent).toContain('Get all site notifications')
    expect(state.fetches).toBe(1) // bo'lim va TelegramConnect bitta so'rovni bo'lishadi
  })

  it('ulangan — to\'liq ko\'rinish: sinov xabari va uzish', async () => {
    state.status = status({ linked: true, username: 'tg_pilot', lang: 'en' })
    await render()

    expect(host.textContent).toContain('Telegram connected')
    expect(host.textContent).toContain('Test message')
    expect(host.textContent).toContain('Disconnect')
  })

  it('bot sozlanmagan yoki foydalanuvchi kirmagan — bo\'lim (ajratgich bilan) chiqmaydi', async () => {
    state.status = status({ enabled: false })
    await render()
    expect(host.innerHTML).toBe('')

    state.user = null
    state.status = status({})
    qc.clear()
    await render()
    expect(host.innerHTML).toBe('')
    expect(state.fetches).toBe(1) // kirmagan foydalanuvchi uchun so'rov yo'q
  })
})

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
  setMuted: vi.fn(),
  setImageMode: vi.fn(),
  toastErr: vi.fn(),
}))

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('../../api/telegram', () => ({
  fetchTelegramStatus: () => {
    state.fetches++
    return Promise.resolve(state.status)
  },
  createTelegramLink: vi.fn(),
  setTelegramLang: vi.fn(() => new Promise(() => {})),
  setTelegramMuted: (types: string[]) => state.setMuted(types),
  setTelegramImageMode: (mode: string) => state.setImageMode(mode),
  unlinkTelegram: vi.fn(),
  sendTelegramTest: vi.fn(),
}))
vi.mock('../../utils/toast', () => ({ toast: { success: vi.fn(), error: state.toastErr, info: vi.fn() } }))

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
  state.setMuted.mockReset()
  state.setImageMode.mockReset()
  state.toastErr.mockReset()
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

  describe('«What to send» — Telegram\'ga qaysi turlar ketadi', () => {
    const toggle = () => host.querySelector('[data-testid="telegram-types"] button') as HTMLButtonElement
    const box = (key: string) => host.querySelector(`input[data-group="${key}"]`) as HTMLInputElement

    async function click(el: HTMLElement) {
      await act(async () => { el.click() })
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    }

    it('ulanmagan — tanlov yo\'q; ulangan — yig\'ilgan, ochilganda 9 ta belgi', async () => {
      state.status = status({})
      await render()
      expect(host.querySelector('[data-testid="telegram-types"]')).toBeNull()

      state.status = status({ linked: true, lang: 'en', mutedTypes: ['ACCESS_REQUEST_APPROVED'] })
      qc.clear()
      await render()
      expect(toggle().textContent).toBe('What to send· 9 of 10') // bo'shliqni gap beradi
      expect(toggle().getAttribute('aria-expanded')).toBe('false')
      expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0)

      await click(toggle())
      const boxes = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      expect(boxes.map((b) => b.dataset.group)).toEqual(['prices', 'routes', 'orders', 'orderFills', 'bots', 'deposits', 'contracts', 'recorder', 'mentions', 'access'])
      // Admin arizalarining bitta turi o'chirilgan — butun guruh o'chiq ko'rinadi
      expect(boxes.map((b) => b.checked)).toEqual([true, true, true, true, true, true, true, true, true, false])
      expect(host.textContent).toContain('Muted notifications stay on the site')
    })

    it('belgi bosilishi bilan saqlanadi: guruhning hamma turlari; javob holatni yangilaydi', async () => {
      state.status = status({ linked: true, lang: 'en', mutedTypes: ['ACCESS_REQUEST_APPROVED'] })
      state.setMuted.mockImplementation((types: string[]) => Promise.resolve(status({ linked: true, lang: 'en', mutedTypes: types })))
      await render()
      await click(toggle())

      await click(box('prices'))
      expect(state.setMuted).toHaveBeenLastCalledWith(['ACCESS_REQUEST_APPROVED', 'PRICE_ALERT'])
      expect(box('prices').checked).toBe(false)
      expect(toggle().textContent).toContain('8 of 10')

      await click(box('access'))
      expect(state.setMuted).toHaveBeenLastCalledWith(['PRICE_ALERT'])
      expect(box('access').checked).toBe(true)
      expect(toggle().textContent).toContain('9 of 10')
    })

    it('saqlanmadi — oldingi holat qaytadi va xato ko\'rsatiladi', async () => {
      state.status = status({ linked: true, lang: 'en', mutedTypes: [] })
      state.setMuted.mockRejectedValue(new Error('500'))
      await render()
      await click(toggle())

      await click(box('mentions'))

      expect(state.setMuted).toHaveBeenCalledWith(['CHAT_MENTION'])
      expect(box('mentions').checked).toBe(true)
      expect(toggle().textContent).toContain('10 of 10')
      expect(state.toastErr).toHaveBeenCalledWith(i18n.t('telegram.error'))
    })

    it('hammasi o\'chirilgan — Telegram\'ga hech narsa kelmasligi aytiladi', async () => {
      state.status = status({
        linked: true, lang: 'en',
        mutedTypes: ['ACCESS_REQUEST_APPROVED', 'ACCESS_REQUEST_REJECTED', 'ACCESS_REQUEST_SUBMITTED',
          'BOT_ALERT', 'CHAT_MENTION', 'CONTRACT_DEADLINE', 'MAP_DEPOSIT_ALERT', 'ORDER_FILLED', 'ORDER_UNDERCUT', 'PRICE_ALERT', 'RECORDER_ALERT', 'ROUTE_ALERT'],
      })
      await render()
      await click(toggle())

      expect(toggle().textContent).toContain('0 of 10')
      expect(host.textContent).toContain('Nothing is sent to Telegram right now.')
    })
  })

  describe('«Item images in bot» — rasm rejimi tanlovi', () => {
    const modeBtn = (m: string) =>
      host.querySelector(`[data-testid="telegram-image-mode"] button[data-mode="${m}"]`) as HTMLButtonElement

    async function click(el: HTMLElement) {
      await act(async () => { el.click() })
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    }

    it('rejimni almashtiradi (preview -> photo -> off) va xatoda eski holatga qaytaradi', async () => {
      state.status = status({ linked: true, lang: 'en', imageMode: 'preview' })
      state.setImageMode.mockImplementation((mode: 'preview' | 'photo' | 'off') =>
        Promise.resolve(status({ linked: true, lang: 'en', imageMode: mode })))
      await render()

      expect(modeBtn('preview').getAttribute('aria-pressed')).toBe('true')
      expect(host.textContent).toContain('Compact message with a small item thumbnail.')

      await click(modeBtn('photo'))
      expect(state.setImageMode).toHaveBeenLastCalledWith('photo')
      expect(modeBtn('photo').getAttribute('aria-pressed')).toBe('true')
      expect(host.textContent).toContain('Card with crisp item artwork above text.')

      state.setImageMode.mockRejectedValueOnce(new Error('500'))
      await click(modeBtn('off'))
      expect(state.setImageMode).toHaveBeenLastCalledWith('off')
      expect(modeBtn('photo').getAttribute('aria-pressed')).toBe('true')
      expect(state.toastErr).toHaveBeenCalledWith(i18n.t('telegram.error'))
    })
  })
})

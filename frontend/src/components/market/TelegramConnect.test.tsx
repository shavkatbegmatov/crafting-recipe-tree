import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import TelegramConnect from './TelegramConnect'
import type { TelegramStatus } from '../../api/telegram'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const state = vi.hoisted(() => ({
  user: { id: 1, username: 'pilot' } as unknown,
  status: null as unknown,
  createLink: vi.fn(),
  setLang: vi.fn(),
  unlink: vi.fn(),
  test: vi.fn(),
  toastOk: vi.fn(),
  toastErr: vi.fn(),
}))

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('../../api/telegram', () => ({
  fetchTelegramStatus: () => Promise.resolve(state.status),
  createTelegramLink: (lang: string) => state.createLink(lang),
  setTelegramLang: (lang: string) => state.setLang(lang),
  unlinkTelegram: () => state.unlink(),
  sendTelegramTest: () => state.test(),
}))
vi.mock('../../utils/toast', () => ({ toast: { success: state.toastOk, error: state.toastErr, info: vi.fn() } }))

const status = (over: Partial<TelegramStatus>): TelegramStatus => ({
  enabled: true, linked: false, username: null, firstName: null, lang: null, linkedAt: null, ...over,
})

let root: Root
let host: HTMLDivElement
let qc: QueryClient

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.user = { id: 1, username: 'pilot' }
  for (const fn of [state.createLink, state.setLang, state.unlink, state.test, state.toastOk, state.toastErr]) fn.mockReset()
  state.setLang.mockImplementation((lang: string) => Promise.resolve(status({ linked: true, lang })))
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

/** Render va so'rovlar (status, promise'lar) tugashini kutish. */
async function render(props: { compact?: boolean; type?: string } = {}) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <TelegramConnect {...props} />
      </QueryClientProvider>,
    )
  })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement | undefined

async function click(el: HTMLElement) {
  await act(async () => { el.click() })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

describe('TelegramConnect', () => {
  it('bot sozlanmagan yoki foydalanuvchi kirmagan — hech narsa chiqmaydi', async () => {
    state.status = status({ enabled: false })
    await render()
    expect(host.innerHTML).toBe('')

    state.user = null
    state.status = status({})
    qc.clear()
    await render()
    expect(host.innerHTML).toBe('')
  })

  it('ulash: oyna bosish paytida ochiladi, havola kelgach t.me ga o\'tadi, kutish matni chiqadi', async () => {
    state.status = status({})
    const win = { opener: {} as unknown, location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window)
    const url = 'https://t.me/erz_online_uz_bot?start=abc'
    state.createLink.mockResolvedValue({ url, expiresAt: '2026-12-09T00:15:00' })
    await render()

    await click(button('Connect Telegram')!)

    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(win.opener).toBeNull()
    expect(state.createLink).toHaveBeenCalledWith('en')
    expect(win.location.href).toBe(url)
    expect(host.textContent).toContain('press “Start”')
    expect(host.querySelector('a')?.getAttribute('href')).toBe(url)
  })

  it('havola olinmasa — oyna yopiladi, xato o\'z tilida', async () => {
    state.status = status({})
    const win = { opener: {}, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window)
    state.createLink.mockRejectedValue(new Error('503'))
    await render()

    await click(button('Connect Telegram')!)

    expect(win.close).toHaveBeenCalled()
    expect(state.toastErr).toHaveBeenCalledWith("Couldn't reach Telegram. Try again later.")
    expect(button('Connect Telegram')).toBeDefined()
  })

  it('ulangan: holat, sinov xabari va uzish; compact — faqat holat', async () => {
    state.status = status({ linked: true, username: 'tg_pilot', lang: 'en' })
    state.test.mockResolvedValue(undefined)
    state.unlink.mockResolvedValue(undefined)
    await render()

    expect(host.textContent).toContain('Telegram connected')
    expect(host.textContent).toContain('@tg_pilot')
    await click(button('Test message')!)
    expect(state.toastOk).toHaveBeenCalledWith('Sent — check Telegram')

    await click(button('Disconnect')!)
    expect(state.unlink).toHaveBeenCalled()
    expect(button('Connect Telegram')).toBeDefined()
    expect(state.setLang).not.toHaveBeenCalled() // til bir xil

    state.status = status({ linked: true, username: 'tg_pilot', lang: 'en' })
    qc.clear()
    await render({ compact: true })
    expect(host.textContent).toContain('Telegram connected')
    expect(button('Test message')).toBeUndefined()
    expect(button('Disconnect')).toBeUndefined()
  })

  it('sayt tili boshqa — bot tili sinxronlanadi', async () => {
    await i18n.changeLanguage('uz-cyr')
    state.status = status({ linked: true, lang: 'ru' })
    await render()

    expect(state.setLang).toHaveBeenCalledTimes(1)
    expect(state.setLang).toHaveBeenCalledWith('uz-cyr')
  })

  it('sinov xabari: bot bloklangan (410) — tushuntirish', async () => {
    state.status = status({ linked: true, lang: 'en' })
    state.test.mockRejectedValue(Object.assign(new Error('gone'), { isAxiosError: true, response: { status: 410 } }))
    await render()

    await click(button('Test message')!)

    expect(state.toastErr).toHaveBeenCalledWith('The bot is blocked in Telegram — connect again')
  })

  it('panel turi Telegram uchun o\'chirilgan — ogohlantirish; boshqa tur yoki tursiz — yo\'q', async () => {
    state.status = status({ linked: true, lang: 'en', mutedTypes: ['PRICE_ALERT'] })
    await render({ compact: true, type: 'PRICE_ALERT' })
    expect(host.querySelector('[data-testid="telegram-muted-here"]')?.textContent)
      .toBe('these are muted in Telegram — see the profile menu')

    await render({ compact: true, type: 'ROUTE_ALERT' })
    expect(host.querySelector('[data-testid="telegram-muted-here"]')).toBeNull()

    await render()
    expect(host.querySelector('[data-testid="telegram-muted-here"]')).toBeNull()
  })
})

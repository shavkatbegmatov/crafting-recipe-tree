import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import MarketRecorderPanel from './MarketRecorderPanel'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  tokensEnabled: [] as boolean[],
  recordersEnabled: [] as boolean[],
  createError: null as unknown,
  recorders: [] as unknown[],
  tokens: [] as unknown[],
}))

vi.mock('../../hooks/useMarket', () => ({
  useMarketTokens: (enabled: boolean) => {
    h.tokensEnabled.push(enabled)
    return { data: enabled ? h.tokens : undefined }
  },
  useMarketRecorders: (enabled: boolean) => {
    h.recordersEnabled.push(enabled)
    return { data: enabled ? h.recorders : undefined, isLoading: false, isError: false }
  },
  useCreateMarketToken: () => ({
    mutate: vi.fn(), isPending: false, isError: h.createError != null, error: h.createError,
  }),
  useRevokeMarketToken: () => ({ mutate: vi.fn() }),
}))

// Telegram holati o'z testlarida; bu yerda faqat qaysi tur uchun chiqqani
vi.mock('./TelegramConnect', () => ({
  default: ({ type }: { type?: string }) => <span data-testid="telegram-connect">{type}</span>,
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  h.tokensEnabled = []
  h.recordersEnabled = []
  h.createError = null
  h.recorders = []
  h.tokens = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function render(props: { canRecord: boolean; isAdmin: boolean }) {
  act(() => {
    root.render(
      <MemoryRouter>
        <MarketRecorderPanel defaultOpen username="pilot" {...props} />
      </MemoryRouter>,
    )
  })
}

const text = () => host.textContent ?? ''

describe('MarketRecorderPanel', () => {
  it("huquqi yo'q foydalanuvchi: nima uchun kerakligi va kimdan so'rashni ko'radi, tokenlar so'ralmaydi", () => {
    render({ canRecord: false, isAdmin: false })
    expect(host.querySelector('[data-testid="recorder-no-access"]')!.textContent)
      .toContain('Ask an administrator to enable it for your account (pilot)')
    expect(host.querySelector('form')).toBeNull()
    expect(host.querySelector('a[download]')).toBeNull()
    expect(h.tokensEnabled.every((e) => !e)).toBe(true)
    expect(host.querySelector('[data-testid="recorders"]')).toBeNull()
  })

  it("huquqi bor foydalanuvchi: ZIP havolasi, setup.bat qadami va token yaratish", () => {
    render({ canRecord: true, isAdmin: false })
    const link = host.querySelector('a[download]') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('/downloads/erz-market-recorder.zip')
    expect(text()).toContain('double-click setup.bat')
    expect(host.querySelector('form')).not.toBeNull()
    expect(h.tokensEnabled).toContain(true)
    // Oddiy foydalanuvchi "Kim yuboradi" ro'yxatini ko'rmaydi va u so'ralmaydi
    expect(host.querySelector('[data-testid="recorders"]')).toBeNull()
    expect(h.recordersEnabled.every((e) => !e)).toBe(true)
  })

  it("tokenlar: recorder holati belgisi va ogohlantirish haqida izoh + Telegram", () => {
    const now = Date.now()
    const token = (id: number, name: string, extra: object) => ({
      id, name, prefix: 'abc', createdAt: '2026-12-01T00:00:00Z', lastUsedAt: null, revokedAt: null, ...extra,
    })
    h.tokens = [
      token(1, 'Work', { health: { status: 'no_traffic', heartbeatAt: new Date(now).toISOString(), lastPacketAt: new Date(now - 12 * 60_000).toISOString() } }),
      token(2, 'Home', { health: { status: 'offline', heartbeatAt: new Date(now - 2 * 3600_000).toISOString(), lastPacketAt: null } }),
      token(3, 'Old', { health: null }),
      token(4, 'Gone', { revokedAt: '2026-12-02T00:00:00Z', health: { status: 'online', heartbeatAt: new Date(now).toISOString(), lastPacketAt: null } }),
    ]
    render({ canRecord: true, isAdmin: false })
    const badges = [...host.querySelectorAll<HTMLElement>('[data-testid="recorder-health"]')]
    expect(badges.map((b) => [b.dataset.status, b.textContent])).toEqual([
      ['no_traffic', "can't see game"],
      ['offline', 'no signal'],
    ])
    expect(badges[0].title).toContain('restart the recorder')
    expect(badges[0].title).toContain('game traffic: 12 minutes ago')
    expect(badges[1].title).toContain('last signal: 2 hours ago')
    expect(text()).toContain("If the recorder can't see the open game for more than 10 minutes")
    expect(host.querySelector('[data-testid="telegram-connect"]')!.textContent).toBe('RECORDER_ALERT')
  })

  it("faol token yo'q — ogohlantirish izohi chiqmaydi", () => {
    render({ canRecord: true, isAdmin: false })
    expect(host.querySelector('[data-testid="telegram-connect"]')).toBeNull()
  })

  it('token yaratish 403 qaytarsa — huquq yo\'qligi aytiladi', () => {
    h.createError = { isAxiosError: true, response: { status: 403 } }
    render({ canRecord: true, isAdmin: false })
    expect(text()).toContain('No recorder access — ask an administrator.')
  })

  it("admin: kim, qachon va qaysi hablardan yuborgani", () => {
    h.recorders = [
      {
        userId: 2, username: 'friend', displayName: 'Do\'st', role: 'USER', enabled: true,
        marketRecorder: true, canRecord: true, activeTokens: 1, lastTokenUsedAt: null,
        snapshots: 12, lastSnapshotAt: new Date(Date.now() - 2 * 3600_000).toISOString(),
        hubs: ['Dia', 'Mareks'],
      },
      {
        userId: 3, username: 'gone', displayName: null, role: 'USER', enabled: true,
        marketRecorder: false, canRecord: false, activeTokens: 1, lastTokenUsedAt: null,
        snapshots: 0, lastSnapshotAt: null, hubs: [],
      },
    ]
    render({ canRecord: true, isAdmin: true })
    const list = host.querySelector('[data-testid="recorders"]')!
    const rows = [...list.querySelectorAll('li')].map((li) => li.textContent)
    expect(rows[0]).toContain("Do'st")
    expect(rows[0]).toContain('@friend')
    expect(rows[0]).toContain('prices: 2 hours ago')
    expect(rows[0]).toContain('snapshots: 12')
    expect(rows[0]).toContain('Dia · Mareks')
    expect(rows[1]).toContain('access revoked')
    expect(rows[1]).toContain('no prices sent yet')
    expect(list.querySelector('a')!.getAttribute('href')).toBe('/admin/users')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import AppUpdateNotice from './AppUpdateNotice'
import { UPDATE_CHECK_MS, UPDATE_MIN_GAP_MS, UPDATE_REMIND_MS } from '../../hooks/useAppUpdate'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLDivElement
let visibility: DocumentVisibilityState

const notice = () => document.querySelector('[data-testid="app-update-notice"]')
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

function mount(props: Parameters<typeof AppUpdateNotice>[0]) {
  act(() => root.render(<AppUpdateNotice {...props} />))
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  vi.useFakeTimers()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AppUpdateNotice', () => {
  it('serverda yangi build chiqsa — yangilashni taklif qiladi', async () => {
    const fetchLatest = vi.fn().mockResolvedValue('B')
    const reload = vi.fn()
    mount({ current: 'A', fetchLatest, reload })

    // Sahifa endigina yuklangan — darhol tekshirmaymiz
    expect(fetchLatest).not.toHaveBeenCalled()
    expect(notice()).toBeNull()

    await tick(UPDATE_CHECK_MS)
    expect(fetchLatest).toHaveBeenCalledTimes(1)
    expect(notice()!.textContent).toContain('A new version of the site is available')

    act(() => (document.querySelector('[data-testid="app-update-reload"]') as HTMLButtonElement).click())
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("build o'zgarmagan bo'lsa yoki javob noma'lum bo'lsa — xabar yo'q", async () => {
    const fetchLatest = vi.fn().mockResolvedValueOnce('A').mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('offline'))
    mount({ current: 'A', fetchLatest })
    await tick(UPDATE_CHECK_MS * 3)
    expect(fetchLatest).toHaveBeenCalledTimes(3)
    expect(notice()).toBeNull()
  })

  it("'Keyinroq' — shu build haqida 30 daqiqa jim turadi, undan yangisi chiqsa darhol ko'rsatadi", async () => {
    const fetchLatest = vi.fn().mockResolvedValue('B')
    mount({ current: 'A', fetchLatest })
    await tick(UPDATE_CHECK_MS)
    act(() => (document.querySelector('[data-testid="app-update-later"]') as HTMLButtonElement).click())
    expect(notice()).toBeNull()

    await tick(UPDATE_CHECK_MS)
    expect(notice()).toBeNull()
    await tick(UPDATE_REMIND_MS - UPDATE_CHECK_MS)
    expect(notice()).not.toBeNull()

    // Yana yashirib, undan ham yangi build chiqadi
    act(() => (document.querySelector('[data-testid="app-update-later"]') as HTMLButtonElement).click())
    fetchLatest.mockResolvedValue('C')
    await tick(UPDATE_CHECK_MS)
    expect(notice()).not.toBeNull()
  })

  it("deploy orqaga qaytarilsa (server yana shu build'ni bersa) — xabar yo'qoladi", async () => {
    const fetchLatest = vi.fn().mockResolvedValueOnce('B').mockResolvedValueOnce('A')
    mount({ current: 'A', fetchLatest })
    await tick(UPDATE_CHECK_MS)
    expect(notice()).not.toBeNull()
    await tick(UPDATE_CHECK_MS)
    expect(notice()).toBeNull()
  })

  it("yashirin tabda so'rov yubormaydi, qayta ko'ringanda darhol tekshiradi", async () => {
    const fetchLatest = vi.fn().mockResolvedValue('B')
    mount({ current: 'A', fetchLatest })
    visibility = 'hidden'
    await tick(UPDATE_CHECK_MS * 2)
    expect(fetchLatest).not.toHaveBeenCalled()

    visibility = 'visible'
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(fetchLatest).toHaveBeenCalledTimes(1)
    expect(notice()).not.toBeNull()
  })

  it("fokus hodisalari ketma-ket kelsa — daqiqasiga bittadan ortiq so'rov yubormaydi", async () => {
    const fetchLatest = vi.fn().mockResolvedValue('A')
    mount({ current: 'A', fetchLatest })
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('online'))
    })
    expect(fetchLatest).toHaveBeenCalledTimes(1)

    await tick(UPDATE_MIN_GAP_MS)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(fetchLatest).toHaveBeenCalledTimes(2)
  })

  it("dev rejimda (build izi yo'q) — umuman tekshirmaydi", async () => {
    const fetchLatest = vi.fn().mockResolvedValue('B')
    mount({ current: null, fetchLatest })
    await tick(UPDATE_CHECK_MS * 2)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(fetchLatest).not.toHaveBeenCalled()
    expect(notice()).toBeNull()
  })
})

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { AxiosError, type AxiosResponse } from 'axios'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMe, login as apiLogin, type AuthUser } from '../api/auth'
import { AuthProvider, useAuth } from './AuthContext'

vi.mock('../api/auth', () => ({ getMe: vi.fn(), login: vi.fn(), register: vi.fn(), updateProfile: vi.fn() }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ME = { username: 'demo', role: 'USER' } as AuthUser
const httpError = (status: number) =>
  new AxiosError('x', undefined, undefined, undefined, { status, data: null } as AxiosResponse)
/** Backend almashayotganda: CORS sarlavhasisiz javob — brauzer uchun oddiy tarmoq xatosi. */
const networkError = () => new AxiosError('Network Error', AxiosError.ERR_NETWORK)

let host: HTMLDivElement
let root: Root
let auth: ReturnType<typeof useAuth>
const versionQuery = vi.fn()

function Probe() {
  auth = useAuth()
  useQuery({ queryKey: ['version'], queryFn: versionQuery, retry: false })
  return null
}

const mount = () => act(async () => {
  root.render(<QueryClientProvider client={new QueryClient()}><AuthProvider><Probe /></AuthProvider></QueryClientProvider>)
})
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const state = () => [auth.user?.username ?? null, auth.isLoading, auth.isReconnecting, localStorage.getItem('token')]

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(getMe).mockReset()
  vi.mocked(apiLogin).mockReset()
  versionQuery.mockReset().mockResolvedValue('5.23.0')
  localStorage.clear()
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
})

describe('AuthProvider: saqlangan token', () => {
  it("server vaqtincha javob bermasa token o'chmaydi, ulanguncha qayta uriniladi", async () => {
    localStorage.setItem('token', 'eski')
    versionQuery.mockRejectedValueOnce(networkError())
    vi.mocked(getMe).mockRejectedValueOnce(networkError()).mockRejectedValueOnce(httpError(503))
      .mockRejectedValueOnce(httpError(404)).mockResolvedValue(ME) // 404 — proksining o'z sahifasi
    await mount()
    expect(state()).toEqual([null, true, true, 'eski'])
    await wait(1000)
    await wait(2000)
    expect(state()).toEqual([null, true, true, 'eski'])
    expect(versionQuery).toHaveBeenCalledTimes(1)
    await wait(4000)
    expect(state()).toEqual(['demo', false, false, 'eski'])
    // uzilishda yiqilgan boshqa so'rov ham qayta yuklandi
    expect(versionQuery).toHaveBeenCalledTimes(2)
    await wait(60_000)
    expect(getMe).toHaveBeenCalledTimes(4)
  })

  it("server rad etsa (401) — darhol chiqariladi", async () => {
    localStorage.setItem('token', 'muddati-otgan')
    vi.mocked(getMe).mockRejectedValue(httpError(401))
    await mount()
    expect(state()).toEqual([null, false, false, null])
    await wait(60_000)
    expect(getMe).toHaveBeenCalledTimes(1)
  })

  it("token yo'q — so'rov ham, kutish ham yo'q", async () => {
    await mount()
    expect(state()).toEqual([null, false, false, null])
    expect(getMe).not.toHaveBeenCalled()
  })

  it("qayta ulanish paytida kirilgan bo'lsa, eski urinish yangi akkauntga tegmaydi", async () => {
    localStorage.setItem('token', 'eski')
    vi.mocked(getMe).mockRejectedValueOnce(networkError())
    await mount()
    vi.mocked(apiLogin).mockResolvedValue({ authenticated: true, token: 'yangi', username: 'demo2', role: 'USER' } as never)
    vi.mocked(getMe).mockResolvedValueOnce({ ...ME, username: 'demo2' }).mockRejectedValue(httpError(401))
    await act(async () => { await auth.login('demo2', 'x') })
    expect(state()).toEqual(['demo2', false, false, 'yangi'])
    await wait(60_000)
    expect(state()).toEqual(['demo2', false, false, 'yangi'])
  })

  it("refreshUser: vaqtinchalik xatoda profil qoladi, 401 da chiqariladi", async () => {
    localStorage.setItem('token', 'eski')
    vi.mocked(getMe).mockResolvedValueOnce(ME).mockRejectedValueOnce(networkError()).mockRejectedValueOnce(httpError(401))
    await mount()
    await act(async () => { await auth.refreshUser() })
    expect(state()).toEqual(['demo', false, false, 'eski'])
    await act(async () => { await auth.refreshUser() })
    expect(state()).toEqual([null, false, false, null])
  })
})

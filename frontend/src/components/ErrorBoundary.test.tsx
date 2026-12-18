import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../i18n'
import ErrorBoundary from './ErrorBoundary'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const reloadResult = { value: true }
const tryReload = vi.fn(() => reloadResult.value)
vi.mock('../utils/staleChunk', async (orig) => ({
  ...(await orig<typeof import('../utils/staleChunk')>()),
  tryReloadForStaleChunk: () => tryReload(),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  tryReload.mockClear()
  // React va ErrorBoundary xatoni konsolga yozadi — test chiqishini toza saqlaymiz
  vi.spyOn(console, 'error').mockImplementation(() => {})
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

function Boom({ error }: { error: Error }): never {
  throw error
}

const render = (error: Error) =>
  act(() => {
    root.render(<ErrorBoundary><Boom error={error} /></ErrorBoundary>)
  })

const stale = new TypeError('Failed to fetch dynamically imported module: https://erz-online.uz/assets/LoginPage-DOouy2ix.js')

describe('ErrorBoundary', () => {
  it('eski build fayli topilmasa — xato emas, qayta yuklanayotgani ko\'rsatiladi', () => {
    reloadResult.value = true
    render(stale)
    expect(tryReload).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('The site was updated')
    expect(host.textContent).not.toContain('Something went wrong')
  })

  it('yaqinda qayta yuklangan bo\'lsa — oddiy xato oynasi (sikl yo\'q)', () => {
    reloadResult.value = false
    render(stale)
    expect(host.textContent).toContain('Something went wrong')
  })

  it('boshqa xato — oddiy xato oynasi, qayta yuklanmaydi', () => {
    render(new Error('boom'))
    expect(tryReload).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Something went wrong')
  })

  it('sahifa chegarasi (inline): boshqa sahifaga o\'tilganda xato tozalanadi', () => {
    const page = (path: string, child: JSX.Element) =>
      act(() => {
        root.render(<ErrorBoundary inline resetKey={path}>{child}</ErrorBoundary>)
      })
    page('/map', <Boom error={new Error('boom')} />)
    expect(host.textContent).toContain('Something went wrong')
    expect(host.querySelector('.min-h-screen')).toBeNull()

    page('/trade', <p>trade page</p>)
    expect(host.textContent).toBe('trade page')
  })
})

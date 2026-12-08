import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import SnapshotTimeline from './SnapshotTimeline'
import { parseTimeline } from '../../utils/marketTimeline'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const T0 = Date.UTC(2026, 11, 7, 10)
const refs = parseTimeline([
  [1, T0 + 60_000, 40, 40, 0],
  [2, T0 + 120_000, 40, 3, 0, 5],
  [3, T0 + 600_000, 40, 0, 1],
  [4, T0 + 900_000, 40, 7, 0],
])

let root: Root
let host: HTMLDivElement
const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect')

beforeEach(async () => {
  await i18n.changeLanguage('en')
  // jsdom'da ResizeObserver va o'lchamlar yo'q: shkala 1000 px deb olinadi
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  rectSpy.mockReturnValue({ left: 0, top: 0, width: 1000, height: 40, right: 1000, bottom: 40, x: 0, y: 0 } as DOMRect)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

function render(over: Partial<Parameters<typeof SnapshotTimeline>[0]> = {}) {
  const props = {
    refs,
    from: T0,
    to: T0 + 1_000_000,
    selected: 1,
    live: false,
    onSelect: vi.fn(),
    onLive: vi.fn(),
    playing: false,
    onTogglePlay: vi.fn(),
    speed: 1,
    onSpeed: vi.fn(),
    loading: false,
    truncated: false,
    locale: 'en-US',
    ...over,
  }
  act(() => root.render(<SnapshotTimeline {...props} />))
  return props
}

const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const slider = () => host.querySelector<HTMLDivElement>('[role="slider"]')!

describe('SnapshotTimeline', () => {
  it('tanlangan snapshot: o\'rni, o\'zgarishlar soni va narxlar qancha amal qilgani', () => {
    render()
    const info = host.querySelector('[data-testid="snapshot-timeline-info"]')!.textContent!
    expect(info).toContain('2 / 4')
    expect(info).toContain('3 prices changed · 5 volumes changed')
    expect(info).toContain('prices held for 8 min')
    expect(slider().getAttribute('aria-valuenow')).toBe('2')
  })

  it('tugmalar: oldingi, keyingi, birinchi, ijro va joriy narxlar', () => {
    const p = render()
    act(() => button('Previous snapshot').click())
    expect(p.onSelect).toHaveBeenLastCalledWith(0)
    act(() => button('Next snapshot').click())
    expect(p.onSelect).toHaveBeenLastCalledWith(2)
    act(() => button('First snapshot of the period').click())
    expect(p.onSelect).toHaveBeenLastCalledWith(0)
    act(() => button('Play snapshots in order').click())
    expect(p.onTogglePlay).toHaveBeenCalledTimes(1)
    const live = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Now'))!
    act(() => live.click())
    expect(p.onLive).toHaveBeenCalledTimes(1)
  })

  it('joriy narxlarda "keyingi" o\'chiq, eng oxirgi snapshot tanlangan', () => {
    render({ selected: 3, live: true })
    expect(button('Next snapshot').disabled).toBe(true)
    expect(host.textContent).toContain('current prices')
  })

  it('klaviatura: strelkalar qo\'shni snapshot, Shift — 10 ta, Esc — joriy narxlar', () => {
    const p = render({ selected: 2 })
    const key = (k: string, shiftKey = false) => act(() => {
      slider().dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }))
    })
    key('ArrowLeft')
    expect(p.onSelect).toHaveBeenLastCalledWith(1)
    key('ArrowRight', true)
    expect(p.onSelect).toHaveBeenLastCalledWith(3)
    key('Home')
    expect(p.onSelect).toHaveBeenLastCalledWith(0)
    key('Escape')
    expect(p.onLive).toHaveBeenCalledTimes(1)
  })

  it('shkalani bosish — eng yaqin snapshot ochiladi', () => {
    const p = render()
    // 1000 px = 1 000 000 ms: 610 px ≈ 3-snapshot (T0 + 600 000). jsdom'da PointerEvent yo'q —
    // React pointer hodisasini nomi bo'yicha oladi
    act(() => {
      slider().dispatchEvent(new MouseEvent('pointerdown', { clientX: 610, button: 0, bubbles: true }))
    })
    act(() => {
      slider().dispatchEvent(new MouseEvent('pointerup', { clientX: 610, button: 0, bubbles: true }))
    })
    expect(p.onSelect).toHaveBeenLastCalledWith(2)
  })

  it('snapshot yo\'q — xabar; tugmalar o\'chiq', () => {
    render({ refs: [], selected: -1 })
    expect(host.textContent).toContain('No snapshots in this period')
    expect(button('Previous snapshot').disabled).toBe(true)
  })
})

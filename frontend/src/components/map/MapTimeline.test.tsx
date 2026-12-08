import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import MapTimeline from './MapTimeline'
import { buildHistoryIndex } from '../../utils/mapHistory'
import type { MapVersion } from '../../api/map'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const T0 = Date.UTC(2026, 11, 7, 10)
const SPAN = 1_000_000
const index = buildHistoryIndex({
  since: new Date(T0 - 1).toISOString(),
  from: new Date(T0).toISOString(),
  to: new Date(T0 + SPAN).toISOString(),
  truncated: false,
  base: [[T0 - 1, 1, 1, 16, 10, 0]],
  changes: [
    [T0 + 100_000, 1, 1, 16, 20, 0],
    [T0 + 400_000, 1, 1, 16, 30, 0],
    [T0 + 400_000, 2, 1, 16, 30, 0],
    [T0 + 800_000, 1, 1, 16, 40, 0],
  ] as MapVersion[],
})
const bots = [
  { id: 'a', label: 'Alpha', color: '#ff3d8b', points: [[T0 + 50_000, 0, 0, 1], [T0 + 90_000, 5, 5, 0]] as [number, number, number, number][] },
]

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
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1000 })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

function render(over: Partial<Parameters<typeof MapTimeline>[0]> = {}) {
  const props = {
    index,
    time: T0 + 500_000 as number | null,
    onTime: vi.fn(),
    onLive: vi.fn(),
    playing: false,
    onTogglePlay: vi.fn(),
    speed: 1,
    onSpeed: vi.fn(),
    bots,
    loading: false,
    locale: 'en-US',
    ...over,
  }
  act(() => root.render(<MapTimeline {...props} />))
  return props
}

const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const slider = () => host.querySelector<HTMLDivElement>('[role="slider"]')!
const info = () => host.querySelector('[data-testid="map-timeline-info"]')!.textContent!

describe('MapTimeline', () => {
  it('tanlangan payt: sana, shu paytgacha o\'zgarishlar soni, marker va bot yo\'lagi', () => {
    render()
    expect(info()).toContain('map changes: 3 of 4')
    expect(host.querySelector('[data-testid="map-timeline-marker"]')).not.toBeNull()
    expect(host.querySelectorAll('[data-testid="map-timeline-lane"]')).toHaveLength(1)
  })

  it('hozirgi xarita: marker yo\'q, "keyingi" o\'chiq', () => {
    render({ time: null })
    expect(info()).toContain('Current map')
    expect(info()).toContain('map changes: 4 of 4')
    expect(host.querySelector('[data-testid="map-timeline-marker"]')).toBeNull()
    expect(button('Next map change').disabled).toBe(true)
  })

  it('tugmalar: qo\'shni o\'zgarish, davr boshi, o\'ynatish va hozir', () => {
    const p = render()
    act(() => button('Previous map change').click())
    expect(p.onTime).toHaveBeenLastCalledWith(T0 + 400_000)
    act(() => button('Next map change').click())
    expect(p.onTime).toHaveBeenLastCalledWith(T0 + 800_000)
    act(() => button('Period start').click())
    expect(p.onTime).toHaveBeenLastCalledWith(T0)
    act(() => button('Play the period').click())
    expect(p.onTogglePlay).toHaveBeenCalledTimes(1)
  })

  it('oxirgi o\'zgarishdan keyin "keyingi" — hozirgi xaritaga', () => {
    const p = render({ time: T0 + 900_000 })
    act(() => button('Next map change').click())
    expect(p.onLive).toHaveBeenCalledTimes(1)
  })

  it('klaviatura: strelka — davrning 1%, Shift — 10%, Home — boshi, Esc — hozir', () => {
    const p = render()
    const key = (k: string, shiftKey = false) => act(() => {
      slider().dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }))
    })
    key('ArrowLeft')
    expect(p.onTime).toHaveBeenLastCalledWith(T0 + 490_000)
    key('ArrowRight', true)
    expect(p.onTime).toHaveBeenLastCalledWith(T0 + 600_000)
    key('Home')
    expect(p.onTime).toHaveBeenLastCalledWith(T0)
    key('Escape')
    expect(p.onLive).toHaveBeenCalledTimes(1)
  })

  it('shkalani bosish va surish — o\'sha payt tanlanadi', () => {
    const p = render()
    // jsdom'da PointerEvent yo'q — React pointer hodisasini nomi bo'yicha oladi
    act(() => {
      slider().dispatchEvent(new MouseEvent('pointerdown', { clientX: 250, button: 0, bubbles: true }))
    })
    expect(p.onTime).toHaveBeenLastCalledWith(T0 + 250_000)
    act(() => {
      slider().dispatchEvent(new MouseEvent('pointermove', { clientX: 300, bubbles: true }))
    })
    expect(p.onTime).toHaveBeenLastCalledWith(T0 + 300_000)
    act(() => {
      slider().dispatchEvent(new MouseEvent('pointerup', { clientX: 300, bubbles: true }))
    })
    act(() => {
      slider().dispatchEvent(new MouseEvent('pointermove', { clientX: 700, bubbles: true }))
    })
    expect(p.onTime).toHaveBeenCalledTimes(2)
  })

  it('tarix yozila boshlagunga qadar — chiziqcha va izoh (faqat o\'sha paytda)', () => {
    const late = { ...index, since: T0 + 300_000 }
    render({ index: late, time: T0 + 100_000 })
    expect(host.querySelector('[data-testid="map-timeline-before"]')?.getAttribute('width')).toBe('300')
    expect(host.querySelector('[data-testid="map-timeline-before-note"]')?.textContent)
      .toContain('Map history is recorded since')
    render({ index: late, time: T0 + 500_000 })
    expect(host.querySelector('[data-testid="map-timeline-before-note"]')).toBeNull()
    render({ index, time: T0 + 100_000 })
    expect(host.querySelector('[data-testid="map-timeline-before"]')).toBeNull()
  })

  it('tarix hali yuklanmagan — tugmalar o\'chiq', () => {
    render({ index: null, time: null })
    expect(info()).toContain('Loading')
    expect(button('Play the period').disabled).toBe(true)
  })
})

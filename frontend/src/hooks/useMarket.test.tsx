import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useMarketHubs, useMarketLiveHandler } from './useMarket'
import type { MarketBase, MarketLatest, MarketLiveUpdate } from '../api/market'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const api = vi.hoisted(() => ({
  fetchMarketBases: vi.fn(),
  fetchMarketLatest: vi.fn(),
}))
vi.mock('../api/market', async (orig) => ({
  ...(await orig<typeof import('../api/market')>()),
  ...api,
}))

let root: Root
let host: HTMLDivElement
let seen: ReturnType<typeof useMarketHubs> | null

function Probe({ enabled }: { enabled: boolean }) {
  seen = useMarketHubs(enabled)
  return null
}

beforeEach(() => {
  seen = null
  api.fetchMarketBases.mockResolvedValue([
    { id: 'mareks', name: 'Mareks', snapshotCount: 3, lastCapturedAt: '2026-12-06T07:00:00Z' },
    { id: 'transit', name: null, snapshotCount: 1, lastCapturedAt: '2026-12-05T20:00:00Z' },
  ])
  api.fetchMarketLatest.mockImplementation(async (base: string) => ({
    base: { id: base },
    snapshotId: 1,
    // Tranzit snapshotida vaqt yo'q — habning oxirgi vaqti olinadi
    capturedAt: base === 'mareks' ? '2026-12-06T08:00:00Z' : null,
    source: 'capture',
    items: [{ code: `${base}-item` }],
  }))
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
})

async function render(enabled: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  await act(async () => {
    root.render(<QueryClientProvider client={client}><Probe enabled={enabled} /></QueryClientProvider>)
  })
  // Hablar ro'yxati, keyin har habning snapshoti — ikki bosqich
  for (let i = 0; i < 5 && seen?.loading !== false; i++) {
    await act(() => new Promise((r) => setTimeout(r, 0)))
  }
}

describe('useMarketHubs', () => {
  it('har hab oxirgi snapshoti bilan, hablar tartibida', async () => {
    await render(true)
    expect(seen!.loading).toBe(false)
    expect(seen!.someFailed).toBe(false)
    expect(seen!.hubs).toEqual([
      { id: 'mareks', name: 'Mareks', capturedAt: '2026-12-06T08:00:00Z', items: [{ code: 'mareks-item' }] },
      { id: 'transit', name: null, capturedAt: '2026-12-05T20:00:00Z', items: [{ code: 'transit-item' }] },
    ])
  })

  it('mehmon — hech narsa so\'ralmaydi', async () => {
    await render(false)
    expect(seen!.hubs).toEqual([])
    expect(api.fetchMarketBases).not.toHaveBeenCalled()
    expect(api.fetchMarketLatest).not.toHaveBeenCalled()
  })

  it('yangilik — narx o\'zgarmagan bo\'lsa ham oxirgi tasdiq vaqti (seenAt)', async () => {
    api.fetchMarketLatest.mockImplementation(async (base: string) => ({
      base: { id: base },
      snapshotId: 1,
      capturedAt: '2026-12-06T08:00:00Z',
      seenAt: base === 'mareks' ? '2026-12-06T09:30:00Z' : null,
      source: 'capture',
      items: [],
    }))
    await render(true)
    expect(seen!.hubs.map((h) => h.capturedAt)).toEqual(['2026-12-06T09:30:00Z', '2026-12-06T08:00:00Z'])
  })
})

describe('useMarketLiveHandler', () => {
  let handle: ((u: MarketLiveUpdate) => void) | null = null
  let client: QueryClient

  function LiveProbe() {
    handle = useMarketLiveHandler()
    return null
  }

  async function mount() {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['market', 'bases'], [
      { id: 'mareks', name: 'Mareks', snapshotCount: 3, lastCapturedAt: '2026-12-06T08:00:00Z', lastSeenAt: '2026-12-06T08:00:00Z' },
    ])
    client.setQueryData(['market', 'latest', 'mareks'], {
      base: { id: 'mareks' }, snapshotId: 1, capturedAt: '2026-12-06T08:00:00Z', seenAt: '2026-12-06T08:00:00Z',
      source: 'capture', items: [],
    })
    await act(async () => {
      root.render(<QueryClientProvider client={client}><LiveProbe /></QueryClientProvider>)
    })
  }

  it('seen — keshdagi vaqt joyida yangilanadi, so\'rov yuborilmaydi', async () => {
    await mount()
    const spy = vi.spyOn(client, 'invalidateQueries')
    act(() => handle!({
      baseId: 'mareks', kind: 'seen', capturedAt: '2026-12-06T08:00:00.000Z', seenAt: '2026-12-06T08:05:00Z',
    }))
    expect(client.getQueryData<MarketLatest>(['market', 'latest', 'mareks'])!.seenAt).toBe('2026-12-06T08:05:00Z')
    expect(client.getQueryData<MarketBase[]>(['market', 'bases'])![0].lastSeenAt).toBe('2026-12-06T08:05:00Z')
    await act(() => new Promise((r) => setTimeout(r, 1100)))
    expect(spy).not.toHaveBeenCalled()
  })

  it('snapshot — shu habning so\'rovlari qisqa kechikish bilan qayta olinadi', async () => {
    await mount()
    const spy = vi.spyOn(client, 'invalidateQueries')
    act(() => handle!({
      baseId: 'mareks', kind: 'snapshot', capturedAt: '2026-12-06T08:10:00Z', seenAt: '2026-12-06T08:10:00Z',
    }))
    expect(client.getQueryData<MarketBase[]>(['market', 'bases'])![0].lastCapturedAt).toBe('2026-12-06T08:10:00Z')
    expect(spy).not.toHaveBeenCalled()
    await act(() => new Promise((r) => setTimeout(r, 1100)))
    expect(spy).toHaveBeenCalledWith({ queryKey: ['market', 'latest', 'mareks'] })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['market', 'history', 'mareks'] })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['market', 'bases'] })
  })

  it('seen, lekin keshda boshqa snapshot — qayta olinadi', async () => {
    await mount()
    const spy = vi.spyOn(client, 'invalidateQueries')
    act(() => handle!({
      baseId: 'mareks', kind: 'seen', capturedAt: '2026-12-06T08:07:00Z', seenAt: '2026-12-06T08:08:00Z',
    }))
    await act(() => new Promise((r) => setTimeout(r, 1100)))
    expect(spy).toHaveBeenCalledWith({ queryKey: ['market', 'latest', 'mareks'] })
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../../i18n'
import { fetchOreBlocks } from '../../api/map'
import { CHUNK, codesMask } from '../../utils/mapCells'
import DepositFinderPanel from './DepositFinderPanel'
import type { CanvasBot } from './GameMapCanvas'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../api/map', () => ({ fetchOreBlocks: vi.fn() }))
vi.mock('../../utils/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

let root: Root
let host: HTMLDivElement

const DENSE_ORE = 24
const WATER_ICE = 27

const chunks: [number, number, number, number, number][] = [
  [5, 5, DENSE_ORE, 0, codesMask([DENSE_ORE])],
  [6, 5, DENSE_ORE, 10, codesMask([DENSE_ORE])],
  [25, 25, DENSE_ORE, 5, codesMask([DENSE_ORE])],
  [12, 12, WATER_ICE, 0, codesMask([WATER_ICE])],
]

const bots: CanvasBot[] = [
  {
    id: 'bot-1',
    label: 'Bot 1',
    color: '#e8c878',
    points: [],
    pos: [2 * CHUNK, 5 * CHUNK],
    lastSeenAt: new Date().toISOString(),
  },
]

beforeEach(async () => {
  await i18n.changeLanguage('en')
  localStorage.clear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

const render = (panel: ReactElement) => root.render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {panel}
  </QueryClientProvider>,
)

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('DepositFinderPanel', () => {
  it('eng yaqin boy konlarni ko\'rsatadi, bosilganda callback va nusxalashni chaqiradi', async () => {
    const onSelect = vi.fn()
    const onClear = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })

    await act(async () => {
      render(
        <DepositFinderPanel
          chunks={chunks}
          bots={bots}
          followedBotId="bot-1"
          highlight={new Set()}
          selectedTargetId={null}
          lang="en"
          locale="en-US"
          onSelectDeposit={onSelect}
          onClearTarget={onClear}
        />,
      )
    })

    expect(host.textContent).toContain('Nearest rich deposits')
    expect(host.textContent).toContain('176 : 176')
    expect(host.textContent).toContain('2 ch')

    const rows = host.querySelectorAll('button[title]')
    const focusBtn = [...rows].find((b) => b.textContent?.includes('176 : 176')) as HTMLButtonElement
    expect(focusBtn).toBeDefined()
    await act(async () => {
      focusBtn.click()
    })

    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect.mock.calls[0][0].target).toEqual([176, 176])
    expect(onSelect.mock.calls[0][1].key).toBe('denseOre')
    expect(onSelect.mock.calls[0][2]?.id).toBe('bot-1')

    const copyBtn = host.querySelector('button[aria-label*="Copy"]') as HTMLButtonElement
    expect(copyBtn).toBeTruthy()
    await act(async () => {
      copyBtn.click()
    })
    expect(writeText).toHaveBeenCalledWith('176, 176')
  })

  it('kondagi minerallarni katalogdagi nom bilan ko\'rsatadi', async () => {
    const names: Record<string, string> = { MagneticMass: 'Магнитная масса', Coltan: 'Колтан' }
    await act(async () => {
      render(
        <DepositFinderPanel
          chunks={chunks}
          bots={bots}
          followedBotId="bot-1"
          highlight={new Set()}
          selectedTargetId={null}
          lang="en"
          locale="en-US"
          itemName={(code) => names[code] ?? code}
          onSelectDeposit={vi.fn()}
          onClearTarget={vi.fn()}
        />,
      )
    })

    expect(host.textContent).toContain('Магнитная масса')
    expect(host.textContent).toContain('(Колтан)')
    expect(host.textContent).not.toContain('Magnetic Mass')
  })

  it("ruda tanlansa aniq bloklarni botga yaqinidan ko'rsatadi va xaritaga beradi", async () => {
    vi.mocked(fetchOreBlocks).mockResolvedValue({
      total: 56,
      blocks: [[400, 160, 4, 3, Date.now() - 3 * 3600_000], [100, 160, 3, 4, Date.now()]],
    })
    const onSelectBlock = vi.fn()
    const onBlocks = vi.fn()
    await act(async () => {
      render(
        <DepositFinderPanel
          chunks={chunks}
          bots={bots}
          followedBotId="bot-1"
          highlight={new Set()}
          selectedTargetId={null}
          lang="en"
          locale="en-US"
          onSelectDeposit={vi.fn()}
          onClearTarget={vi.fn()}
          onSelectBlock={onSelectBlock}
          onBlocks={onBlocks}
        />,
      )
    })
    expect(fetchOreBlocks).not.toHaveBeenCalled()

    const oreSelect = host.querySelector('select[aria-label="Ore"]') as HTMLSelectElement
    // xaritada yo'q jins (metall) rudasi ro'yxatda ham yo'q
    expect([...oreSelect.options].map((o) => o.value)).toEqual(['', 'Borate', 'Coltan', 'Salt', 'Uraninite', 'Wolframite'])
    await act(async () => {
      oreSelect.value = 'Uraninite'
      oreSelect.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })

    // jins kodi, shakl, bot joyi (64 ga yaxlitlangan) va bot yo'ldoshi (Korda) hududi
    expect(vi.mocked(fetchOreBlocks).mock.calls[0]).toEqual([DENSE_ORE, '4x3', 64, 192, { x0: 0, y0: 0, x1: 82, y1: 81 }])
    expect(host.textContent).toContain('56')
    const rows = [...host.querySelectorAll('button[title="Show the block on the map"]')] as HTMLButtonElement[]
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('101 : 162'), expect.stringContaining('402 : 161'),
    ])
    expect(rows[1].textContent).toContain('seen 3 hours ago')
    expect(onBlocks.mock.lastCall![0].map((b: { rect: object }) => b.rect)).toEqual([
      { x: 100, y: 160, w: 3, h: 4 }, { x: 400, y: 160, w: 4, h: 3 },
    ])

    await act(async () => { rows[0].click() })
    expect(onSelectBlock.mock.calls[0][0].target).toEqual([101, 162])
    expect(onSelectBlock.mock.calls[0][1].oreCode).toBe('Uraninite')
    expect(onSelectBlock.mock.calls[0][3]?.id).toBe('bot-1')

    // blok tugmasi qayta bosilsa — yana oddiy konlar, xaritadagi ramkalar olinadi
    const chip = host.querySelector('button[aria-pressed="true"][title="Find these blocks on the map"]') as HTMLButtonElement
    await act(async () => { chip.click() })
    expect(onBlocks.mock.lastCall![0]).toBeNull()
    expect(host.textContent).toContain('176 : 176')
  })

  it("hududda blok bo'lmasa butun xaritadan qidirishni taklif qiladi", async () => {
    vi.mocked(fetchOreBlocks).mockReset().mockResolvedValue({ total: 0, blocks: [] })
    await act(async () => {
      render(
        <DepositFinderPanel
          chunks={chunks}
          bots={bots}
          followedBotId="bot-1"
          highlight={new Set()}
          selectedTargetId={null}
          lang="en"
          locale="en-US"
          onSelectDeposit={vi.fn()}
          onClearTarget={vi.fn()}
        />,
      )
    })
    const chip = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('(Uraninite)'))!
    await act(async () => { chip.click() })
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    const widen = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Search the whole map')!
    await act(async () => { widen.click() })
    expect(vi.mocked(fetchOreBlocks).mock.lastCall![4]).toBeNull()
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(host.textContent).toContain('No such whole blocks')
    expect(host.textContent).not.toContain('Search the whole map')
  })

  it("qimmat bloklar: faqat hududda bor jinslardan, bot modullari bilan; bosilsa shu ruda qidiriladi", async () => {
    vi.mocked(fetchOreBlocks).mockReset().mockResolvedValue({ total: 0, blocks: [] })
    const prices: Record<string, number> = { Uraninite: 1000, Coltan: 100, Rhodium: 9999, Salt: 1 }
    await act(async () => {
      render(
        <DepositFinderPanel
          chunks={chunks}
          bots={bots}
          followedBotId="bot-1"
          highlight={new Set()}
          selectedTargetId={null}
          lang="en"
          locale="en-US"
          onSelectDeposit={vi.fn()}
          onClearTarget={vi.fn()}
          sale={(c, kg) => (prices[c] ? prices[c] * kg : null)}
          miningProfile={{
            capturedAt: new Date().toISOString(),
            skills: [{ code: 'Mining', level: 10, mult: 2 }],
            bots: [{ id: 'bot-1', drill: 4, body: 1, drillCode: 'Impactor', bodyCode: null, items: [] }],
          }}
        />,
      )
    })
    const top = [...host.querySelectorAll('[data-testid="top-blocks"] button')] as HTMLButtonElement[]
    // Korda ×2 · Mining ×2, bur ehtimolni ×4: 0,01 kg · 40% · 1000 va 0,1 kg · 8% · 100; metall (Rhodium) bu yerda yo'q
    expect(top.map((b) => b.textContent)).toEqual(['Uraninite4×3≈ 16.00 ₣', 'Coltan2×2≈ 3.20 ₣', 'Salt3×2≈ 0.10 ₣'])
    await act(async () => { top[1].click() })
    expect(vi.mocked(fetchOreBlocks).mock.lastCall!.slice(0, 2)).toEqual([DENSE_ORE, '2x2'])
    expect(host.querySelector('[data-testid="top-blocks"] button[aria-pressed="true"]')?.textContent).toContain('Coltan')
  })
})

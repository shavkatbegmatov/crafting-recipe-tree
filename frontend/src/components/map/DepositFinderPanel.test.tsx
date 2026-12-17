import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import { CHUNK, codesMask } from '../../utils/mapCells'
import DepositFinderPanel from './DepositFinderPanel'
import type { CanvasBot } from './GameMapCanvas'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../utils/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }))

let root: Root
let host: HTMLDivElement

const DENSE_ORE = 23
const WATER_ICE = 26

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
      root.render(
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
      root.render(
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
})

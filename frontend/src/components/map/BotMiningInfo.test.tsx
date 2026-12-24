import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import BotMiningInfo from './BotMiningInfo'
import { botMining } from '../../utils/botMining'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const AT = Date.now()
const MINING = botMining({
  status: 'mining',
  extraction: {
    startedAt: AT - 378_000,
    at: AT,
    items: [
      { code: 'Chalcopyrite', amount: 55.38, rate: 411.6 },
      { code: 'Alumite', amount: 7.41, rate: 93.5 },
      { code: 'Molybdenite', amount: 4.42, rate: 55.9 },
      { code: 'Cobaltite', amount: 1.02, rate: 9.5, missed: 0.3 },
      { code: 'Bismuth', amount: 3.15, rate: 0 },
    ],
  },
}, AT)!

const NAMES: Record<string, string> = { Chalcopyrite: 'Медная руда', Alumite: 'Алунит' }
const itemLabel = (code: string) => ({ name: NAMES[code] ?? code, imageUrl: null })

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  // Seans taymeri "hozir" dan hisoblanadi — to'liq ishga tushirishda modul yuklanishi va render
  // orasida bir necha soniya o'tadi, shuning uchun soat AT da to'xtatiladi
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(AT)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

function render(open: boolean, onToggle = () => {}) {
  act(() => {
    root.render(
      <BotMiningInfo
        mining={MINING}
        running
        open={open}
        onToggle={onToggle}
        itemLabel={itemLabel}
        sale={(code, kg) => (code === 'Chalcopyrite' ? kg * 11 : null)}
        locale="ru-RU"
      />,
    )
  })
}

describe('BotMiningInfo', () => {
  it('ixcham qator: hozir qazilayotgan 3 ta mineral nomi, "+N" va seans taymeri', () => {
    let toggled = 0
    render(false, () => { toggled++ })
    const button = host.querySelector('button')!
    expect(button.textContent).toContain('Медная руда')
    expect(button.textContent).toContain('Алунит')
    expect(button.textContent).toContain('Molybdenite')
    expect(button.textContent).toContain('+2')
    expect(button.textContent).toMatch(/06:1[89]/)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    act(() => button.click())
    expect(toggled).toBe(1)
    expect(host.textContent).not.toContain('кг/ч')
  })

  it('ochilganda: seans jami, tezlik, avvalgilar, ₣/soat va olinmaganlar', () => {
    render(true)
    const text = host.textContent ?? ''
    expect(text).toContain('кг/ч')
    const cells = [...host.querySelectorAll('.grid > span')].map((s) => s.textContent)
    expect(cells.slice(3, 6)).toEqual(['Медная руда', '55,4', '412'])
    expect(cells).toContain('Bismuth')
    expect(text).toContain('Ранее в этой сессии')
    expect(text).toContain('Bismuth')
    expect(text).toMatch(/≈ 4\s528 ₣\/ч/)
    expect(text).toContain('Не собрано: Cobaltite 0,3 кг')
  })
})

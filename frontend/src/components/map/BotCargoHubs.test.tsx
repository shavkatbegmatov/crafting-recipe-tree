import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import BotCargoHubs from './BotCargoHubs'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const NOW = Date.parse('2026-12-25T04:00:00Z')
const SALES = [
  { hubId: 'e', hubName: 'Западный транзит Эупорие', capturedAt: '2026-12-06T04:00:00Z', revenue: 261_168, unsoldKg: 2327 },
  { hubId: 'm', hubName: 'Хаб «Марекс», Карпо', capturedAt: '2026-12-25T03:50:00Z', revenue: 156_352, unsoldKg: 0.4 },
]

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function render(sales = SALES, split: number | null = 401_778, partial = false) {
  act(() => {
    root.render(<BotCargoHubs sales={sales} split={split} partial={partial} now={NOW} locale="ru-RU" />)
  })
  return (host.textContent ?? '').replace(/\s/g, ' ')
}

describe('BotCargoHubs', () => {
  it("har hab: tushum, narx yoshi (eskisi ajratiladi) va olinmaydigan qismi", () => {
    const text = render()
    const rows = [...host.querySelectorAll('li')]
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent!.replace(/\s/g, ' ')).toContain('261 168 ₣')
    expect(rows[0].querySelector('.text-amber-400\\/90')!.textContent).toBe('19 дней назад')
    expect(rows[0].textContent).toMatch(/не купят 2\s327 кг/)
    // yangi narx ajratilmaydi, bir kg dan kam qoldiq yozilmaydi
    expect(rows[1].querySelector('.text-amber-400\\/90')).toBeNull()
    expect(rows[1].textContent).not.toContain('не купят')
    expect(text).toContain('401 778 ₣')
  })

  it("bo'lib sotish deyarli foyda bermasa — yozilmaydi; qisman yukda «≥»", () => {
    expect(render(SALES, 261_500)).not.toContain('261 500')
    expect(render(SALES, null, true)).toContain('≥ 261 168 ₣')
  })

  it("hech bir hab olmasa — hech narsa chiqmaydi", () => {
    expect(render([], null)).toBe('')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import MapCellMenu, { type CellMenuInfo } from './MapCellMenu'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const QUARTZ: CellMenuInfo = {
  isRock: true,
  title: 'Кварцевый массив',
  note: 'Силикатная порода',
  flags: { walkable: false, diggable: true },
  shape: '2×2',
  drops: [{ code: 'Alumite', kg: 0.05, pct: 20 }, { code: 'Quartz', kg: 0.08, pct: 25 }],
}
const NAMES: Record<string, string> = { Alumite: 'Алюмит', Quartz: 'Кварц' }

let root: Root
let host: HTMLDivElement
const onToggleMark = vi.fn()
const onClose = vi.fn()

function render(info: CellMenuInfo, marked = false) {
  act(() => root.render(
    <MapCellMenu
      cell={[4801, 20888]} info={info} anchor={{ left: 100, right: 140, top: 80 }} size={{ w: 800, h: 600 }}
      marked={marked} onToggleMark={onToggleMark} onClose={onClose}
      itemLabel={(code) => ({ name: NAMES[code] ?? code, imageUrl: null })} locale="ru-RU"
    />,
  ))
  return host.textContent!.replace(/\s/g, ' ')
}

const press = (init: KeyboardEventInit, target: EventTarget = window) =>
  act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init })) })

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  onToggleMark.mockClear()
  onClose.mockClear()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('MapCellMenu', () => {
  it("o'yindagidek: nom, joy, belgilar va bazaviy drop", () => {
    const text = render(QUARTZ)
    for (const part of [
      'Скала', 'Кварцевый массив', '[4801, 20888]', 'Силикатная порода', 'Непроходимое', 'Копаемое',
      'Добыча (2×2):', 'Алюмит0,05 кг · вер. 20%', 'Кварц0,08 кг · вер. 25%', 'Базовый дроп', 'Поставить метку',
    ]) expect(text).toContain(part)
    expect(text).not.toContain('Некопаемое')
  })

  it("qaziladigan, lekin rudasiz jins va qazilmaydigan hujayra", () => {
    expect(render({ ...QUARTZ, title: 'Сжатый лёд', note: null, shape: null, drops: [] })).toContain('Добыча:Руды нет')
    const empty = render({
      isRock: false, title: 'Пусто', note: null, flags: { walkable: true, diggable: false }, shape: null, drops: [],
    }, true)
    expect(empty).toContain('Клетка')
    expect(empty).toContain('Проходимое Некопаемое')
    expect(empty).not.toContain('Добыча')
    expect(empty).toContain('Убрать метку')
  })

  it('L — belgi, Escape va tashqariga bosish — yopadi; maydonda yozilganda L ishlamaydi', () => {
    render(QUARTZ)
    press({ code: 'KeyL', key: 'д' })
    act(() => host.querySelector('button')!.click())
    expect(onToggleMark).toHaveBeenCalledTimes(2)

    const input = document.createElement('input')
    document.body.appendChild(input)
    press({ code: 'KeyL', key: 'l' }, input)
    press({ code: 'KeyL', key: 'l', ctrlKey: true })
    input.remove()
    expect(onToggleMark).toHaveBeenCalledTimes(2)

    const down = (el: Element) => act(() => { el.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    down(host.querySelector('button')!)
    expect(onClose).not.toHaveBeenCalled()
    down(document.body)
    press({ key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

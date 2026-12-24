import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import i18n from '../../i18n'
import MapCellMenu, { type CellMenuInfo, type CellMenuMining } from './MapCellMenu'
import type { SaleRevenue } from '../../utils/miningValue'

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
const NAMES: Record<string, string> = { Alumite: 'Алюмит', Quartz: 'Кварц', BodyCargo: 'Добывающий корпус' }

let root: Root
let host: HTMLDivElement
const onToggleMark = vi.fn()
const onClose = vi.fn()
const onBot = vi.fn()

const module = (id: string, drill: number) => (
  { id, drill, body: 1.1, drillCode: drill > 1 ? 'Impactor' : null, bodyCode: 'BodyCargo', items: [] }
)
const MINING: CellMenuMining = {
  skills: [{ code: 'Mining', level: 135, mult: 2.0484 }, { code: 'Granulation', level: 46, mult: 3.0881 }],
  region: 1,
  bots: [
    { id: 'a', label: 'BOT 1', mining: module('a', 4) },
    { id: 'b', label: 'BOT 2', mining: module('b', 1) },
  ],
  botId: 'a',
  onBot,
}

function render(info: CellMenuInfo, marked = false, mining: CellMenuMining | null = null,
  sale?: SaleRevenue) {
  act(() => root.render(
    <MapCellMenu
      cell={[4801, 20888]} info={info} anchor={{ left: 100, right: 140, top: 80 }} size={{ w: 800, h: 600 }}
      mining={mining} marked={marked} onToggleMark={onToggleMark} onClose={onClose}
      itemLabel={(code) => ({ name: NAMES[code] ?? code, imageUrl: null })} locale="ru-RU" sale={sale}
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
  onBot.mockClear()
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

  it("to'liq hisob o'yindagidek: bur, korpus, ko'nikmalar va jami", () => {
    const text = render(QUARTZ, false, MINING)
    expect(text).toContain('Алюмитбазовый дроп0,05 кг · вер. 20%эффект отбойникавер. ×4добывающий корпус×1,1'
      + 'добыча×2,05грануляция×3,09ИТОГО0,35 кг · вер. 80%')
    expect(text).toContain('ИТОГО0,56 кг · вер. 100%')
    expect(text).not.toContain('Базовый дроп')
  })

  it("bot almashtiriladi: bursiz botda ehtimol bazaviy qoladi", () => {
    render(QUARTZ, false, MINING)
    const select = host.querySelector('select')!
    expect([...select.options].map((o) => o.text)).toEqual(['BOT 1', 'BOT 2'])
    act(() => {
      select.value = 'b'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onBot).toHaveBeenCalledWith('b')
    const text = render(QUARTZ, false, { ...MINING, botId: 'b' })
    expect(text).not.toContain('отбойник')
    expect(text).toContain('ИТОГО0,56 кг · вер. 25%')
  })

  it("puldagi qiymat: bozor narxi bilan, narx bo'lmasa qator chiqmaydi", () => {
    const sale: SaleRevenue = (code, kg) => (code === 'Quartz' ? 100 * kg : null)
    // bazaviy: 0,08 кг · 25% · 100 ₣; to'liq: 0,08 · 1,1 · 2,0484 · 3,0881 · 100% · 100 ₣
    expect(render(QUARTZ, false, null, sale)).toContain('В деньгах за раз≈ 2,00 ₣')
    expect(render(QUARTZ, false, MINING, sale)).toContain('В деньгах за раз≈ 55,67 ₣')
    expect(render(QUARTZ, false, MINING, () => null)).not.toContain('₣')
    expect(render(QUARTZ, false, MINING)).not.toContain('₣')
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

  it("protofluid: o'rnida nima chiqishi taxmini izoh ostida", () => {
    const text = render({
      isRock: false, title: 'Протофлюид', note: 'Позже здесь появляется новая порода.', forecast: 'Скорее всего: Реголит.',
      flags: { walkable: true, diggable: false }, shape: null, drops: [],
    })
    expect(text).toContain('новая порода.Скорее всего: Реголит.')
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

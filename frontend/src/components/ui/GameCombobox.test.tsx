import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import GameCombobox, { type ComboboxOption } from './GameCombobox'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const OPTIONS: ComboboxOption[] = [
  { value: 'Admin' },
  { value: 'Pilot', sublabel: 'pilot_01' },
  { value: 'FstudioAdm' },
  { value: 'Rival' },
]

let root: Root
let host: HTMLDivElement

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function Controlled({ initial = '', onPick = vi.fn(), emptyText = 'Empty' }: {
  initial?: string
  onPick?: (v: string) => void
  emptyText?: string
}) {
  const [val, setVal] = useState(initial)
  return (
    <GameCombobox
      value={val}
      onChange={(next) => {
        setVal(next)
        onPick(next)
      }}
      options={OPTIONS}
      emptyText={emptyText}
      clearLabel="Clear"
    />
  )
}

const render = (props: { initial?: string; onPick?: (v: string) => void; emptyText?: string } = {}) =>
  act(() => {
    root.render(<Controlled {...props} />)
  })

const inputEl = () => host.querySelector('input[role="combobox"]') as HTMLInputElement
const optionEls = () => [...host.querySelectorAll<HTMLButtonElement>('[role="option"]')]
const typeText = (value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(inputEl(), value)
    inputEl().dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('GameCombobox', () => {
  it("fokusda barcha variantlar ko'rinadi, yozganda prefix birinchi bo'lib filtrlanadi", () => {
    render()
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    act(() => {
      inputEl().focus()
    })
    expect(optionEls().map((o) => o.textContent)).toEqual(['Admin', 'Pilotpilot_01', 'FstudioAdm', 'Rival'])

    typeText('adm')
    expect(optionEls().map((o) => o.textContent)).toEqual(['Admin', 'FstudioAdm'])

    typeText('not-exists')
    expect(optionEls()).toHaveLength(0)
    expect(host.querySelector('[role="listbox"]')?.textContent).toBe('Empty')
  })

  it('klaviatura (ArrowDown/Enter/Escape), tanlash, tozalash va tashqariga bosish ishlaydi', () => {
    const onPick = vi.fn()
    render({ onPick })

    act(() => {
      inputEl().focus()
    })
    act(() => {
      inputEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    act(() => {
      inputEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    act(() => {
      inputEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })

    expect(onPick).toHaveBeenCalledWith('Pilot')
    expect(inputEl().value).toBe('Pilot')
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    // Qayta ochilganda barcha variantlar ko'rinadi (browsing)
    act(() => {
      inputEl().click()
    })
    expect(optionEls()).toHaveLength(4)

    // Tozalash tugmasi
    const clearBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Clear"]')!
    act(() => {
      clearBtn.click()
    })
    expect(inputEl().value).toBe('')
    expect(optionEls()).toHaveLength(4)

    // Escape yopadi
    act(() => {
      inputEl().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    // Bosib tanlash va tashqariga bosib yopish
    act(() => {
      inputEl().click()
    })
    act(() => {
      optionEls()[3].click()
    })
    expect(inputEl().value).toBe('Rival')
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    act(() => {
      inputEl().click()
    })
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(host.querySelector('[role="listbox"]')).toBeNull()
  })
})

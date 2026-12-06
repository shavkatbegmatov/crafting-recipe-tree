import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import MiningSitesPanel from './MiningSitesPanel'

// React act() muhiti (testing-library'siz render)
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const auth = vi.hoisted(() => ({ user: { id: 1 } as { id: number } | null }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('ru')
  auth.user = { id: 1 }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (gameCode: string | null) =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <MiningSitesPanel gameCode={gameCode} />
      </MemoryRouter>,
    )
  })

const chips = () => [...host.querySelectorAll('li')].map((li) => (li.textContent ?? '').replace(/\s+/g, ' ').trim())

describe('MiningSitesPanel', () => {
  it("yo'ldoshlar: qanchalik ko'p uchrashi, PvP va qazish koeffitsienti; har biri xaritaga havola", () => {
    render('Wolframite')
    expect(host.textContent).toContain('Где добывать')
    // Wolframite faqat Gimaliyada, kam uchraydi; u yerda PvP va jins qazish ×2
    expect(chips()).toEqual(['ГималияредкоPvP×2'])
    expect([...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/map?sat=elara'])
  })

  it("ko'p uchraydigan joylari birinchi", () => {
    render('CarbonMass')
    expect(chips()).toEqual(['Валетудочасто', 'Карпочасто', 'Диачасто'])
  })

  it('kirmagan foydalanuvchiga havola yo\'q (xarita yopiq), ma\'lumot ko\'rinadi', () => {
    auth.user = null
    render('Zircon')
    expect(chips()).toEqual(['КордаредкоPvP×2'])
    expect(host.querySelector('a')).toBeNull()
  })

  it("mineral bo'lmagan item yoki o'yin kodi yo'q — panel chiqmaydi", () => {
    render('Plastic')
    expect(host.innerHTML).toBe('')
    render(null)
    expect(host.innerHTML).toBe('')
  })
})

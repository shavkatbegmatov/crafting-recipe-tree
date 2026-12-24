import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import type { Contract } from '../api/contracts'
import type { GameActiveContract, GameContractOffer, GameContracts, GameRequirement } from '../api/gameContracts'
import ContractsPage from './ContractsPage'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const names = (name: string) => ({ name, nameUz: name, nameEn: name, nameUzCyr: name })
const inHours = (h: number) => new Date(Date.now() + h * 3600_000 + 30_000).toISOString()
const quartz = (required: number, delivered = 0): GameRequirement => ({
  code: 'Quartz', itemId: 1, pieces: false, required, delivered,
})
const stage = (company: string, template: string) => ({
  company, project: 'CargoCatapult', projectName: names('Cargo Catapult'), template, templateName: names(template),
  hint: null, number: 1,
})
const active = (over: Partial<GameActiveContract> = {}): GameActiveContract => ({
  stage: stage('Marex', 'Pour Foundation'), instanceId: 'a', requirements: [quartz(50, 10)], reward: 2500,
  progressDelta: 1, progress: 4, cap: 10, zone: { x: -1200, y: 860 }, acceptedAt: inHours(-1), expiresAt: inHours(5),
  deliveredCount: 0, deliveredFed: 0, bonusCoef: 3, fromBaseStorage: true, cancelRefund: 'Base',
  objectiveProgress: 0, objectiveTarget: 0, checklist: [], claimable: false, progressPct: 20, ...over,
})
const offer = (company: string, reward: number, required: number): GameContractOffer => ({
  stage: stage(company, `${company} stage`), requirements: [quartz(required)], reward, progressDelta: 1, progress: 0,
  cap: 5, zone: null, fromBaseStorage: false, durationSeconds: 86400, objectiveTarget: 0,
})
const game = (over: Partial<GameContracts> = {}): GameContracts => ({
  capturedAt: new Date().toISOString(), offers: [], active: [], companies: [], seasonBoundary: null, seasonEnd: null,
  bonus: { available: false, readyAt: null, coef: 0 }, ...over,
})
const manual: Contract = {
  id: 7, corporation: 'MAREX', title: 'My plan', project: null, referenceCode: null, reward: 100, deadline: null,
  notes: null, completed: false, createdAt: '', updatedAt: '',
  requirements: [{ itemId: 1, requiredQuantity: 5, deliveredQuantity: 0 }],
}

const state = vi.hoisted(() => ({
  user: { username: 'pilot' } as unknown, game: undefined as unknown, contracts: [] as unknown[],
}))

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }))
vi.mock('../hooks/useGameContracts', () => ({ useGameContracts: () => ({ data: state.game }) }))
vi.mock('../hooks/useContracts', () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false, isSuccess: false })
  return {
    useContracts: () => ({ data: state.contracts, isLoading: false, isError: false }),
    useCreateContract: mutation, useUpdateContract: mutation, useDeleteContract: mutation,
  }
})
vi.mock('../hooks/useGameStorage', () => ({
  useGameStorage: () => ({
    data: [{ baseId: 'b', baseName: 'Base', home: true, capturedAt: '', items: [{ code: 'Quartz', itemId: 1, amountKg: 20, pieces: false }] }],
  }),
}))
vi.mock('../hooks/useInventory', () => ({ useInventory: () => ({ data: [] }) }))
vi.mock('../hooks/useMarket', () => {
  const hubs = [{
    id: 'h', name: 'Hub', capturedAt: '',
    items: [{ code: 'Quartz', itemId: 1, asks: [{ price: 10, amountKg: 1000 }], bids: [], bestAsk: 10, pieces: false }],
  }]
  return { useMarketHubs: () => ({ hubs, loading: false, someFailed: false }) }
})
vi.mock('../hooks/useItems', () => {
  const items = [{ id: 1, gameCode: 'Quartz', imageUrl: null, categoryCode: 'RAW', name: 'Кварц', nameUz: 'Kvars', nameEn: 'Quartz', nameUzCyr: 'Кварц' }]
  return { useItems: () => ({ data: items }), useCategories: () => ({ data: [] }) }
})
vi.mock('../components/market/TelegramConnect', () => ({ default: () => null }))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  state.user = { username: 'pilot' }
  state.game = game()
  state.contracts = []
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = () => act(() => {
  root.render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><ContractsPage /></MemoryRouter>,
  )
})
const text = () => (host.textContent ?? '').replace(/\s+/g, ' ')
const hrefs = () => [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'))

describe('ContractsPage', () => {
  it('olingan kontrakt: bonusli mukofot, topshirilgani, ombor, zona va kalkulyator', () => {
    state.game = game({ active: [active()] })
    render()
    expect(text()).toContain('Pour Foundation')
    expect(text()).toContain('7,500 ₣')          // 2500 × 3 — birinchi topshirish
    expect(text()).toContain('10 /50 kg')
    expect(text()).toContain('5h 0m left')
    expect(text()).toContain('4 / 10')
    expect(text()).toContain('return to the nearest base')
    expect(hrefs()).toContain('/map?x=-1200&y=860&z=4')
    expect(hrefs()).toContain('/calculator?need=1:40&for=Marex%20%E2%80%94%20Pour%20Foundation')
    expect(hrefs()).toContain('/calculator?need=1:20&for=Marex%20%E2%80%94%20Pour%20Foundation')   // ombordagi 20 dan tashqari
  })

  it('takliflar solishtiriladi, eng foydalisi belgilanadi', () => {
    state.game = game({ offers: [offer('Marex', 900, 50), offer('Valtera', 900, 10)] })
    render()
    const cards = [...host.querySelectorAll('article')]
    expect(cards).toHaveLength(2)
    expect(cards[0].textContent).not.toContain('Best deal')
    expect(cards[1].textContent).toContain('Best deal')
    expect(cards[1].textContent).toContain('covers deliveries: 2')
    // hammasi bitta bazada bor / yetmasa — qaysi bazada qancha borligi
    expect(cards[1].textContent).toContain('Everything is available at: Base')
    expect(cards[0].textContent).toContain('Where to pick up:Base — Quartz 20 kg')
  })

  it('kontrakt olingan bo\'lsa takliflar yig\'ilgan, bosilsa ochiladi', () => {
    state.game = game({ active: [active()], offers: [offer('Valtera', 900, 10)] })
    render()
    expect(text()).not.toContain('Valtera stage')
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Company offers'))!
    act(() => button.click())
    expect(text()).toContain('Valtera stage')
  })

  it('topshiriqli kontrakt va mavsum paneli', () => {
    state.game = game({
      active: [active({
        requirements: [], zone: null, claimable: true, progressPct: 100, bonusCoef: 0,
        checklist: [{ kind: 'BuildCells', item: null, fed: 0, done: true, count: 50, progress: 50 },
          { kind: 'NewKind', item: null, fed: 0, done: false, count: 0, progress: 0 }],
      })],
      companies: [{ code: 'Marex', total: 100, mine: 20 }, { code: 'Clarion', total: 300, mine: 0 }],
      seasonBoundary: inHours(30), seasonEnd: inHours(90), bonus: { available: false, readyAt: inHours(2), coef: 3 },
    })
    render()
    expect(text()).toContain('Build road: 50 / 50')
    expect(text()).toContain('Contract condition')
    expect(text()).toContain('claim the reward')
    expect(text()).toContain('1d 6h left')
    expect(text()).toContain('Shift bonus ×3 in 2h')
    expect(text()).toContain('75% · 300.00 ₣')
    expect(text()).toContain('your share 20.00 ₣')
  })

  it('ma\'lumot kelmagan bo\'lsa — qanday ulash; eskirgan bo\'lsa — ogohlantirish', () => {
    state.game = game({ capturedAt: null })
    render()
    expect(text()).toContain('Contracts straight from the game')
    expect(hrefs()).toContain('/market')
    state.game = game({ capturedAt: inHours(-20) })
    render()
    expect(text()).toContain('The data is outdated')
  })

  it('qo\'lda kiritilgani alohida; login qilinmasa ham sahifa yiqilmaydi', () => {
    state.contracts = [manual]
    render()
    expect(text()).toContain('Added manually')
    expect(text()).toContain('My plan')
    state.user = null
    render()
    expect(text()).toContain('Log in')
    state.user = { username: 'pilot' }
    render()
    expect(text()).toContain('My plan')
  })
})

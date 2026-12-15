import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import TradeHistory from './TradeHistory'
import type { MarketDealHistory } from '../../api/marketDeals'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockCreate = vi.fn()
const mockDelete = vi.fn()

const HISTORY: MarketDealHistory = {
  summary: {
    totalCount: 2,
    sellCount: 1,
    buyCount: 1,
    soldTotal: 7995,
    boughtTotal: 3000,
    cashbackTotal: 12.5,
    netTotal: 5007.5,
  },
  deals: [
    {
      id: 11,
      orderId: 'o1',
      baseId: 'dia',
      hub: 'Хаб «Диа»',
      code: 'Water',
      itemId: 1,
      name: 'Вода',
      nameUz: 'Suv',
      nameEn: 'Water',
      nameUzCyr: 'Сув',
      imageUrl: null,
      pieces: false,
      side: 'ask',
      qty: 500,
      price: 15.99,
      total: 7995,
      cashback: 12.5,
      balance: 114693.29,
      exact: true,
      manual: false,
      note: null,
      dealtAt: '2026-12-16T00:15:00',
    },
    {
      id: 12,
      orderId: 'o2',
      baseId: 'dia',
      hub: 'Хаб «Диа»',
      code: 'Drill',
      itemId: 2,
      name: 'Бур',
      nameUz: "Burg'u",
      nameEn: 'Drill',
      nameUzCyr: 'Бур',
      imageUrl: null,
      pieces: true,
      side: 'bid',
      qty: 2,
      price: 1500,
      total: 3000,
      cashback: 0,
      balance: null,
      exact: true,
      manual: true,
      note: 'manual',
      dealtAt: '2026-12-15T20:00:00',
    },
  ],
  byItem: [
    {
      code: 'Water',
      itemId: 1,
      name: 'Вода',
      nameUz: 'Suv',
      nameEn: 'Water',
      nameUzCyr: 'Сув',
      imageUrl: null,
      pieces: false,
      sellCount: 1,
      soldQty: 500,
      soldTotal: 7995,
      avgSellPrice: 15.99,
      buyCount: 0,
      boughtQty: 0,
      boughtTotal: 0,
      avgBuyPrice: null,
      cashbackTotal: 12.5,
      netTotal: 8007.5,
    },
  ],
}

vi.mock('../../hooks/useMarketDeals', () => ({
  useMarketDealHistory: () => ({ data: HISTORY, isLoading: false, isError: false }),
  useCreateManualDeal: () => ({ mutate: mockCreate, isPending: false }),
  useDeleteMarketDeal: () => ({ mutate: mockDelete, isPending: false }),
}))

vi.mock('../../hooks/useItems', () => ({
  useItems: () => ({
    data: [{ id: 1, name: 'Вода', nameUz: 'Suv', nameEn: 'Water', nameUzCyr: 'Сув', gameCode: 'Water', imageUrl: null }],
  }),
}))

let root: Root
let host: HTMLDivElement

beforeEach(async () => {
  await i18n.changeLanguage('en')
  mockCreate.mockReset()
  mockDelete.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (matches: (x: { code: string }) => boolean = () => true) =>
  act(() => {
    root.render(
      <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <TradeHistory
          hubs={[{ id: 'dia', name: 'Хаб «Диа»', capturedAt: new Date().toISOString(), items: [] }]}
          nameOf={(x) => x.nameEn || x.code}
          matches={matches}
          locale="en-US"
        />
      </MemoryRouter>,
    )
  })

describe('TradeHistory', () => {
  it('KPI kartalar, jurnal/itemlar jadvali, qidiruv filtri, qo\'lda qo\'shish va o\'chirish', () => {
    render()
    expect(host.querySelector('[data-testid="kpi-sold"]')!.textContent).toContain('+7,995')
    expect(host.querySelector('[data-testid="kpi-bought"]')!.textContent).toContain('-3,000')
    expect(host.querySelector('[data-testid="kpi-net"]')!.textContent).toContain('+5,008')
    expect(host.querySelector('[data-testid="kpi-cashback"]')!.textContent).toContain('+12.50')
    expect(host.querySelectorAll('[data-testid="deal-history-row"]')).toHaveLength(2)

    // By item ko'rinishi
    const byItemBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'By item')!
    act(() => byItemBtn.click())
    expect(host.querySelectorAll('[data-testid="deal-item-row"]')).toHaveLength(1)

    // Jurnalga qaytib, qatorni o'chirish
    const listBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Journal')!
    act(() => listBtn.click())
    const delBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Delete"]')!
    act(() => delBtn.click())
    expect(mockDelete).toHaveBeenCalledWith(11)

    // Qo'lda qo'shish formasini ochish
    const addBtn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Add manual'))!
    act(() => addBtn.click())
    expect(host.querySelector('[data-testid="manual-deal-form"]')).not.toBeNull()
  })

  it('qidiruv filtri qo\'llanganda KPI ham ko\'rinayotgan qatorlar bo\'yicha qayta hisoblanadi', () => {
    render((x) => x.code === 'Water')
    expect(host.querySelectorAll('[data-testid="deal-history-row"]')).toHaveLength(1)
    expect(host.querySelector('[data-testid="kpi-bought"]')!.textContent).toContain('0.00')
    expect(host.querySelector('[data-testid="kpi-sold"]')!.textContent).toContain('+7,995')
  })
})

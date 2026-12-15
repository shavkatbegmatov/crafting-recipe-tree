import { describe, it, expect } from 'vitest'
import { dealsToCsv } from './dealHistoryCsv'
import type { MarketDealRow } from '../api/marketDeals'

describe('dealsToCsv', () => {
  it('UTF-8 BOM, sarlavha va vergul/qo\'shtirnoq ekranlashni to\'g\'ri chiqaradi', () => {
    const rows: MarketDealRow[] = [
      {
        id: 1,
        orderId: 'o1',
        baseId: 'dia',
        hub: 'Хаб "Марекс", Карпо',
        code: 'Water',
        itemId: 2,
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
    ]
    const csv = dealsToCsv(rows, (r) => r.name ?? r.code)
    expect(csv.startsWith('\uFEFFdate,side,item,')).toBe(true)
    expect(csv).toContain('"Хаб ""Марекс"", Карпо"')
    expect(csv).toContain(',sell,Вода,Water,')
    expect(csv).toContain(',live,')
  })
})

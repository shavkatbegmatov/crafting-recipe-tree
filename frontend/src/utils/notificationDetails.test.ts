import { describe, it, expect, beforeAll } from 'vitest'
import i18n from '../i18n'
import type { AppNotification } from '../api/notifications'
import { formatNotificationDetails } from './notificationDetails'

const base: Omit<AppNotification, 'type'> = {
  id: 1,
  actorUsername: null,
  link: null,
  params: null,
  read: false,
  createdAt: '2026-12-16T00:15:00Z',
}

const getField = (obj: unknown, field: string) => {
  if (!obj || typeof obj !== 'object') return ''
  const v = (obj as Record<string, unknown>)[field]
  return typeof v === 'string' ? v : ''
}

describe('formatNotificationDetails', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('ru')
  })

  it('ORDER_FILLED: barcha qatorlar, aniq = belgisi, keshbek va balans', () => {
    const params = JSON.stringify({
      baseId: 'dia',
      hub: 'Хаб «Диа»',
      count: 3,
      cashback: 12.5,
      balance: 114693.29,
      fills: [
        { code: 'Water', name: 'Вода', side: 'ask', filledQty: 500, price: 15.99, total: 7995, pieces: false, exact: true },
        { code: 'Drill', side: 'bid', filledQty: 2, price: 1500, total: 3000, pieces: true, exact: true },
      ],
    })
    const res = formatNotificationDetails({ ...base, type: 'ORDER_FILLED', params }, i18n.t, 'ru-RU', getField)
    expect(res.title).toBe('Сделки по вашим ордерам')
    expect(res.hub).toBe('Хаб «Диа»')
    expect(res.lines.map((l) => l.replace(/\s/g, ' '))).toEqual([
      'Продано Вода: 500 кг × 15,99 ₣ = 7 995 ₣',
      'Куплено Drill: 2 шт × 1 500 ₣ = 3 000 ₣',
      '· ещё сделок: 1',
    ])
    expect(res.meta?.map((m) => m.replace(/\s/g, ' '))).toEqual([
      'Кэшбэк: +12,50 ₣',
      'Баланс: 114 693 ₣',
    ])
  })

  it('WALLET_INCOME, ORDER_UNDERCUT, ROUTE_ALERT va CHAT_MENTION iqtibosi', () => {
    const wallet = formatNotificationDetails({
      ...base,
      type: 'WALLET_INCOME',
      params: JSON.stringify({
        delta: 2089.98,
        balance: 4152.78,
        matches: [{ code: 'Borate', name: 'Борат', hub: 'Хаб «Диа»' }],
      }),
    }, i18n.t, 'ru-RU', getField)
    expect(wallet.lines.map((l) => l.replace(/\s/g, ' '))).toEqual([
      'Баланс +2 090 ₣ (сейчас 4 153 ₣)',
      'возможно: Борат (Хаб «Диа»)',
    ])

    const undercut = formatNotificationDetails({
      ...base,
      type: 'ORDER_UNDERCUT',
      params: JSON.stringify({
        baseId: 'dia',
        hub: 'Хаб «Диа»',
        count: 2,
        orders: [
          { code: 'Alumite', name: 'Алюмит', side: 'ask', myPrice: 5.0, rivalPrice: 4.9 },
          { code: 'Quartz', name: 'Кварц', side: 'bid', myPrice: 12.0, rivalPrice: 12.5 },
        ],
      }),
    }, i18n.t, 'ru-RU', getField)
    expect(undercut.hub).toBe('Хаб «Диа»')
    expect(undercut.lines).toHaveLength(2)

    const routes = formatNotificationDetails({
      ...base,
      type: 'ROUTE_ALERT',
      params: JSON.stringify({
        baseId: 'dia',
        hub: 'Хаб «Диа»',
        count: 1,
        routes: [{ code: 'Water', name: 'Вода', from: 'a', fromName: 'Диа', to: 'b', toName: 'Марекс', profit: 5000 }],
      }),
    }, i18n.t, 'ru-RU', getField)
    expect(routes.lines[0].replace(/\s/g, ' ')).toBe('Вода: Диа → Марекс — +5 000 ₣')

    const mention = formatNotificationDetails({
      ...base,
      type: 'CHAT_MENTION',
      actorUsername: 'Pilot',
      params: JSON.stringify({ text: 'Salom, narx tushdi!' }),
    }, i18n.t, 'ru-RU', getField)
    expect(mention.title).toBe('Pilot упомянул вас в чате')
    expect(mention.quote).toBe('Salom, narx tushdi!')
  })
})

import { describe, it, expect } from 'vitest'
import { TELEGRAM_TYPE_GROUPS, isGroupOn, toggleGroup } from './telegramTypes'

const group = (key: string) => TELEGRAM_TYPE_GROUPS.find((g) => g.key === key)!

describe('telegramTypes', () => {
  it('guruhlar Telegram\'ga ketadigan 13 turni bir martadan qamraydi', () => {
    const all = TELEGRAM_TYPE_GROUPS.flatMap((g) => [...g.types])
    expect(new Set(all).size).toBe(all.length)
    expect([...all].sort()).toEqual([
      'ACCESS_REQUEST_APPROVED', 'ACCESS_REQUEST_REJECTED', 'ACCESS_REQUEST_SUBMITTED',
      'BOT_ALERT', 'CHAT_MENTION', 'CONTRACT_DEADLINE', 'MAP_DEPOSIT_ALERT', 'ORDER_FILLED', 'ORDER_UNDERCUT', 'PRICE_ALERT', 'RECORDER_ALERT', 'ROUTE_ALERT', 'WALLET_INCOME',
    ])
  })

  it('isGroupOn — guruhning birorta turi o\'chirilgan bo\'lsa guruh o\'chiq', () => {
    expect(isGroupOn(group('access'), [])).toBe(true)
    expect(isGroupOn(group('access'), ['ACCESS_REQUEST_REJECTED'])).toBe(false)
    expect(isGroupOn(group('prices'), ['ACCESS_REQUEST_REJECTED'])).toBe(true)
  })

  it('toggleGroup — guruhning hamma turlari birga; boshqalar saqlanadi, takrorsiz va tartibda', () => {
    expect(toggleGroup(['PRICE_ALERT'], group('access'), false)).toEqual([
      'ACCESS_REQUEST_APPROVED', 'ACCESS_REQUEST_REJECTED', 'ACCESS_REQUEST_SUBMITTED', 'PRICE_ALERT',
    ])
    expect(toggleGroup(['ACCESS_REQUEST_REJECTED', 'PRICE_ALERT'], group('access'), true)).toEqual(['PRICE_ALERT'])
    expect(toggleGroup(['PRICE_ALERT'], group('prices'), false)).toEqual(['PRICE_ALERT'])
    expect(toggleGroup([], group('mentions'), true)).toEqual([])
  })
})

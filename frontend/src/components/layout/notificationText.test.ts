import { describe, it, expect, beforeEach } from 'vitest'
import i18n from '../../i18n'
import { notificationText } from './NotificationBell'
import type { AppNotification } from '../../api/notifications'

const base: AppNotification = {
  id: 1, type: 'PRICE_ALERT', actorUsername: null, link: '/market?base=dia&item=Zircon', read: false,
  createdAt: '2026-12-07T00:00:00Z',
}

// useLocalizedField'ning sodda o'rnini bosuvchi: en — nameEn, ru — name
const getField = (obj: unknown, field: string) => {
  const o = obj as Record<string, string | undefined>
  return (i18n.language === 'en' ? o[`${field}En`] : o[field]) ?? ''
}

describe('notificationText', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it('PRICE_ALERT: item nomi, shart, joriy narx va hab', () => {
    const params = JSON.stringify({
      code: 'Zircon', side: 'bid', direction: 'above', threshold: 63, price: 63.15, baseId: 'dia', hub: 'Хаб «Диа»',
      itemId: 11, name: 'Циркон', nameEn: 'Zircon',
    })
    expect(notificationText({ ...base, params }, i18n.t, 'ru-RU', getField))
      .toBe('Циркон: Покупка ≥ 63,00 ₣ — сейчас 63,15 ₣ (Хаб «Диа»)')
  })

  it("item katalogda topilmasa — kod; params buzuq bo'lsa — umumiy matn; boshqa turlar o'zgarmaydi", () => {
    const params = JSON.stringify({ code: 'MeteoricIron', side: 'ask', direction: 'below', threshold: 1200, price: 1150, baseId: 'x', hub: null })
    // ru raqam guruhlari tor bo'shliq (U+202F) bilan — oddiy bo'shliqqa keltiramiz
    expect(notificationText({ ...base, params }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Meteoric Iron: Продажа ≤ 1 200 ₣ — сейчас 1 150 ₣ (x)')
    expect(notificationText({ ...base, params: '{oops' }, i18n.t, 'ru-RU', getField)).toBe('Сработало уведомление о цене')
    expect(notificationText({ ...base, type: 'CHAT_MENTION', actorUsername: 'bob' }, i18n.t, 'ru-RU', getField))
      .toBe('bob упомянул вас в чате')
  })
})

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

  it("ROUTE_ALERT: eng foydali yo'l, qolganlari soni; nomsiz hab — #id oxiri; params buzuq — umumiy matn", () => {
    const route = (over: object) => ({
      code: 'Ammonia', from: 'mareks', fromName: 'Хаб «Марекс»', to: 'dia', toName: 'Хаб «Диа»', profit: 5995.4, qty: 200,
      name: 'Аммиак', nameEn: 'Ammonia', ...over,
    })
    const n = { ...base, type: 'ROUTE_ALERT' as const, link: '/trade?fresh=1' }
    const many = JSON.stringify({ baseId: 'dia', hub: 'Хаб «Диа»', count: 3, routes: [route({}), route({ code: 'Salt', profit: 500 })] })
    expect(notificationText({ ...n, params: many }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Выгодный маршрут — Аммиак: Хаб «Марекс» → Хаб «Диа», +5 995 ₣ · ещё маршрутов: 2')

    const one = JSON.stringify({ count: 1, routes: [route({ name: null, code: 'RockSalt', from: 'base-123456789', fromName: null, profit: 12.5 })] })
    expect(notificationText({ ...n, params: one }, i18n.t, 'ru-RU', getField))
      .toBe('Выгодный маршрут — Rock Salt: #456789 → Хаб «Диа», +12,50 ₣')
    expect(notificationText({ ...n, params: '{"routes":[]}' }, i18n.t, 'ru-RU', getField)).toBe('Появились выгодные маршруты')
    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField)).toBe('Появились выгодные маршруты')
  })

  it("ORDER_UNDERCUT: birinchi order — tomon, item, sizning va raqib narxi; nomsiz hab — #id oxiri; params buzuq — umumiy matn", () => {
    const n = { ...base, type: 'ORDER_UNDERCUT' as const, link: '/trade?mode=orders' }
    const many = JSON.stringify({
      baseId: 'dia', hub: 'Хаб «Диа»', count: 3,
      orders: [
        { code: 'Alumite', side: 'ask', myPrice: 2, rivalPrice: 1.95, name: 'Алюмит', nameEn: 'Alumite' },
        { code: 'Salt', side: 'bid', myPrice: 10, rivalPrice: 11 },
      ],
    })
    expect(notificationText({ ...n, params: many }, i18n.t, 'ru-RU', getField))
      .toBe('Ваш ордер перебили — Продажа Алюмит: ваша 2,00 ₣, у другого 1,95 ₣ (Хаб «Диа») · ещё ордеров: 2')

    const one = JSON.stringify({ baseId: 'base-123456789', hub: null, count: 1, orders: [{ code: 'CarbonMass', side: 'bid', myPrice: 1500, rivalPrice: 1510 }] })
    expect(notificationText({ ...n, params: one }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Ваш ордер перебили — Покупка Carbon Mass: ваша 1 500 ₣, у другого 1 510 ₣ (#456789)')
    expect(notificationText({ ...n, params: '{"orders":[{"code":"X"}]}' }, i18n.t, 'ru-RU', getField)).toBe('Ваши ордера перебили')
    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField)).toBe('Ваши ордера перебили')
  })

  it('ORDER_FILLED: sotildi/olindi, dona/kg, qolganlari soni va buzuq params', () => {
    const n = { ...base, type: 'ORDER_FILLED' as const, link: '/trade?mode=orders' }
    const askParams = JSON.stringify({
      baseId: 'dia', hub: 'Хаб «Диа»', count: 2,
      fills: [
        { code: 'Alumite', name: 'Алюмит', side: 'ask', filledQty: 320, remainingQty: 180, price: 2.5, total: 800, pieces: false },
        { code: 'Drill', side: 'bid', filledQty: 2, remainingQty: 0, price: 1500, total: 3000, pieces: true },
      ],
    })
    expect(notificationText({ ...n, params: askParams }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Продано — Алюмит: 320 кг ≈ 800,00 ₣ (Хаб «Диа») · ещё сделок: 1')

    const bidParams = JSON.stringify({
      baseId: 'base-123456789', hub: null, count: 1,
      fills: [{ code: 'Drill', side: 'bid', filledQty: 2, remainingQty: 0, price: 1500, total: 3000, pieces: true }],
    })
    expect(notificationText({ ...n, params: bidParams }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Куплено — Drill: 2 шт ≈ 3 000 ₣ (#456789)')

    const exactParams = JSON.stringify({
      baseId: 'dia', hub: 'Хаб «Диа»', count: 1, balance: 114693.29,
      fills: [{ code: 'Water', name: 'Вода', side: 'ask', filledQty: 500, price: 15.99, total: 7995, pieces: false, exact: true }],
    })
    expect(notificationText({ ...n, params: exactParams }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Продано — Вода: 500 кг = 7 995 ₣ (Хаб «Диа») · баланс 114 693 ₣')

    expect(notificationText({ ...n, params: '{"fills":[]}' }, i18n.t, 'ru-RU', getField)).toBe('Сделка по вашему ордеру')
    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField)).toBe('Сделка по вашему ордеру')
  })

  it("BOT_ALERT: idle, cargo, energy, botName bo'lmasa id boshi, params buzuq — umumiy matn", () => {
    const n = { ...base, type: 'BOT_ALERT' as const, link: '/map?x=4903&y=21578&z=6' }
    const idle = JSON.stringify({
      kind: 'idle', botId: '3f09f548-7377-4210-8211-8f1b1ac15c80', botName: 'Bot 2', x: 4903, y: 21578, idleMinutes: 7,
    })
    expect(notificationText({ ...n, params: idle }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Bot 2 простаивает 7 мин (4 903 : 21 578)')

    const cargo = JSON.stringify({
      kind: 'cargo', botId: '3f09f548-7377-4210-8211-8f1b1ac15c80', botName: null, x: 12, y: 34, cargoKg: 6143.4, thresholdKg: 5000,
    })
    expect(notificationText({ ...n, params: cargo }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Bot 3f09f548: трюм 6 143 кг (порог 5 000 кг, 12 : 34)')

    const energy = JSON.stringify({
      kind: 'energy', botId: '3f09f548-7377-4210-8211-8f1b1ac15c80', botName: 'Bot 2',
    })
    expect(notificationText({ ...n, params: energy }, i18n.t, 'ru-RU', getField))
      .toBe('Bot 2: закончилась энергия (—)')
    const energyCargo = JSON.stringify({
      kind: 'energy', botId: '3f09f548-7377-4210-8211-8f1b1ac15c80', botName: 'Bot 1', x: 4587, y: 21064, energy: 7, cargoKg: 4006,
    })
    expect(notificationText({ ...n, params: energyCargo }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Bot 1: закончилась энергия, в трюме 4 006 кг (4 587 : 21 064)')

    expect(notificationText({ ...n, params: '{"kind":"idle"}' }, i18n.t, 'ru-RU', getField))
      .toBe('Сработало уведомление о боте')
    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField))
      .toBe('Сработало уведомление о боте')
  })

  it('MAP_DEPOSIT_ALERT: bot va yangi hudud holatlari hamda buzuq params', () => {
    const n = { ...base, type: 'MAP_DEPOSIT_ALERT' as const, link: '/map?x=5201&y=21968&z=6' }
    const botParams = JSON.stringify({
      trigger: 'bot', botId: '3f09f548', botName: 'Bot 1', rockKey: 'silicateRock', x: 5201, y: 21968, satellite: 'elara',
    })
    expect(notificationText({ ...n, params: botParams }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Bot 1 у жилы: Силикатная порода (Гималия, 5 201 : 21 968)')

    const chunkParams = JSON.stringify({
      trigger: 'chunk', rockKey: 'denseOre', x: 1040, y: 1040, satellite: 'corda',
    })
    expect(notificationText({ ...n, params: chunkParams }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Найдена богатая жила: Плотная руда (Корда, 1 040 : 1 040)')

    // protofluid — kon emas: o'rnida keyin yangi jins paydo bo'ladi
    expect(notificationText({ ...n, params: botParams.replace('silicateRock', 'protofluid') }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Протофлюид: здесь формируется новая порода, рядом Bot 1 (Гималия, 5 201 : 21 968)')
    expect(notificationText({ ...n, params: chunkParams.replace('denseOre', 'protofluid') }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Протофлюид: здесь формируется новая порода (Корда, 1 040 : 1 040)')
    const likely = JSON.stringify({ ...JSON.parse(chunkParams), rockKey: 'protofluid', likely: ['carbonaceousRock', 'regolith'] })
    expect(notificationText({ ...n, params: likely }, i18n.t, 'ru-RU', getField).replace(/\s/g, ' '))
      .toBe('Протофлюид: здесь формируется новая порода (Корда, 1 040 : 1 040). '
        + 'Скорее всего появится: Углистая порода, Реголит')

    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField)).toBe('Найдена богатая жила на карте')
  })

  it('CONTRACT_DEADLINE: nom, qolgan vaqt, bajarilish foizi va buzuq params holati', () => {
    const n = { ...base, type: 'CONTRACT_DEADLINE' as const, link: '/contracts' }
    const params = JSON.stringify({
      contractId: 7, corporation: 'MAREX', title: 'Тормозная секция', stage: '3h', minutesLeft: 165, progressPct: 40, remainingItems: 2,
    })
    expect(notificationText({ ...n, params }, i18n.t, 'ru-RU', getField))
      .toBe('Срок контракта «MAREX — Тормозная секция» — осталось 2 ч 45 мин (выполнено 40%)')
    // O'yindan kelgan kontrakt: nom sayt tilida
    const fromGame = JSON.stringify({
      corporation: 'Marex', title: 'Заливка фундамента', titleUz: 'Poydevor quyish', stage: '24h', minutesLeft: 600, progressPct: 5,
    })
    const uzField = (o: unknown, f: string) => (o as Record<string, string>)[`${f}Uz`]
    expect(notificationText({ ...n, params: fromGame }, i18n.t, 'ru-RU', uzField)).toContain('«Marex — Poydevor quyish»')
    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField))
      .toBe('Истекает срок контракта')
  })

  it("RECORDER_ALERT: trafik yo'q (daqiqa bilan), yana ishlayapti va buzuq params", () => {
    const n = { ...base, type: 'RECORDER_ALERT' as const, link: '/market' }
    const noTraffic = JSON.stringify({ kind: 'no_traffic', tokenId: 5, recorder: 'Ишхона', minutes: 12 })
    expect(notificationText({ ...n, params: noTraffic }, i18n.t, 'ru-RU', getField))
      .toBe('Рекордер «Ишхона» не видит игру уже 12 мин — цены, склады и боты на сайт не приходят. Перезапустите рекордер')
    const resumed = JSON.stringify({ kind: 'resumed', tokenId: 5, recorder: 'Ишхона' })
    expect(notificationText({ ...n, params: resumed }, i18n.t, 'ru-RU', getField))
      .toBe('Рекордер «Ишхона» снова видит трафик игры')
    expect(notificationText({ ...n, params: '{"kind":"other"}' }, i18n.t, 'ru-RU', getField))
      .toBe('Рекордер не видит игру')
    expect(notificationText({ ...n, params: null }, i18n.t, 'ru-RU', getField))
      .toBe('Рекордер не видит игру')
  })
})

/**
 * Telegram'ga ketadigan bildirishnoma turlari — profil menyusida guruh bo'yicha yoqiladi yoki
 * o'chiriladi (admin arizalarining uch turi bitta belgida). Backend'dagi
 * {@code TelegramTexts.NOTIFICATION_TYPES} bilan bir xil bo'lishi kerak.
 *
 * Serverda "o'chirilganlar" saqlanadi: yangi tur qo'shilsa u sukut bo'yicha yoqilgan bo'ladi.
 */
export const TELEGRAM_TYPE_GROUPS = [
  { key: 'prices', types: ['PRICE_ALERT'] },
  { key: 'routes', types: ['ROUTE_ALERT'] },
  { key: 'orders', types: ['ORDER_UNDERCUT'] },
  { key: 'orderFills', types: ['ORDER_FILLED', 'WALLET_INCOME'] },
  { key: 'bots', types: ['BOT_ALERT'] },
  { key: 'deposits', types: ['MAP_DEPOSIT_ALERT'] },
  { key: 'contracts', types: ['CONTRACT_DEADLINE'] },
  { key: 'recorder', types: ['RECORDER_ALERT'] },
  { key: 'mentions', types: ['CHAT_MENTION'] },
  { key: 'access', types: ['ACCESS_REQUEST_SUBMITTED', 'ACCESS_REQUEST_APPROVED', 'ACCESS_REQUEST_REJECTED'] },
] as const

export type TelegramTypeGroup = (typeof TELEGRAM_TYPE_GROUPS)[number]

/** Guruh yoqilganmi: uning birorta turi ham o'chirilmagan. */
export function isGroupOn(group: TelegramTypeGroup, muted: readonly string[]): boolean {
  return group.types.every((type) => !muted.includes(type))
}

/** Guruhni yoqish yoki o'chirish — yangi o'chirilganlar ro'yxati (takrorsiz, alifbo tartibida). */
export function toggleGroup(muted: readonly string[], group: TelegramTypeGroup, on: boolean): string[] {
  const next = new Set(muted)
  for (const type of group.types) {
    if (on) next.delete(type)
    else next.add(type)
  }
  return [...next].sort()
}

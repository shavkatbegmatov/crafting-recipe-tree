import client from './client'

/** Bot xabarlarida material rasmlarini ko'rsatish rejimi. */
export type TelegramImageMode = 'preview' | 'photo' | 'off'

/** Akkauntning Telegram holati. enabled=false — serverda bot sozlanmagan (blok ko'rsatilmaydi). */
export interface TelegramStatus {
  enabled: boolean
  linked: boolean
  username: string | null
  firstName: string | null
  /** Bot xabarlari tili (sayt tili bilan sinxronlanadi) */
  lang: string | null
  linkedAt: string | null
  /** Telegram'ga yuborilmaydigan bildirishnoma turlari (saytda baribir ko'rinadi) */
  mutedTypes?: string[]
  /** Bot xabarlarida material rasmlari rejimi */
  imageMode?: TelegramImageMode | null
}

/** Bir martalik havola: t.me/<bot>?start=<token>, 15 daqiqa amal qiladi. */
export interface TelegramLink {
  url: string
  expiresAt: string
}

export async function fetchTelegramStatus(): Promise<TelegramStatus> {
  const { data } = await client.get('/telegram')
  return data
}

export async function createTelegramLink(lang: string): Promise<TelegramLink> {
  const { data } = await client.post('/telegram/link', { lang })
  return data
}

export async function setTelegramLang(lang: string): Promise<TelegramStatus> {
  const { data } = await client.put('/telegram/lang', { lang })
  return data
}

/** O'chirilgan turlarning to'liq ro'yxati (oldingisi almashtiriladi); javob — yangi holat. */
export async function setTelegramMuted(types: string[]): Promise<TelegramStatus> {
  const { data } = await client.put('/telegram/muted', { types })
  return data
}

/** Bot xabarlarida material rasmlarini ko'rsatish rejimi (preview / photo / off). */
export async function setTelegramImageMode(mode: TelegramImageMode): Promise<TelegramStatus> {
  const { data } = await client.put('/telegram/image-mode', { mode })
  return data
}

export async function unlinkTelegram(): Promise<void> {
  await client.delete('/telegram')
}

export async function sendTelegramTest(): Promise<void> {
  await client.post('/telegram/test')
}

import type { BotExtraction, BotExtractionItem, BotTelemetry } from '../api/map'
import { MINERALS, tripValue, type SaleRevenue } from './miningValue'

/** Qazish qadami shundan beri kelmagan bo'lsa — seans tugagan (backend `EXTRACTION_STALE_MS`). */
export const MINING_STALE_MS = 30_000
/** Taymer oxirgi yangilanishdan keyin ko'pi bilan shuncha oldinga yuradi (soatlar farqi bo'lsa ham). */
const TIMER_LEAD_MS = 15_000
const WASTE_ROCK = 'wasterock'

export interface BotMining {
  /** Seans boshi va oxirgi qazish qadami (unix ms, recorder soati). */
  startedAt: number
  at: number
  /** Hozir qazilayotganlar: tezlik bo'yicha, bo'sh jins oxirida. */
  active: BotExtractionItem[]
  /** Seansda avvalroq olingan (hozir qazilmayapti). */
  earlier: BotExtractionItem[]
  /** Olinmay qolganlar. */
  missed: BotExtractionItem[]
}

const isWasteRock = (code: string) => code.toLowerCase() === WASTE_ROCK

/** Qazib olinadigan (kg bilan o'lchanadigan) narsami: mineral yoki bo'sh jins. */
export const isMineral = (code: string) => isWasteRock(code) || MINERALS.includes(code)

/**
 * Botning joriy qazish seansi yoki null: seans yo'q, bot bazada yoki oxirgi qadam
 * bot oxirgi ko'ringan paytdan `MINING_STALE_MS` dan eski.
 */
export function botMining(
  telemetry: BotTelemetry | null | undefined,
  lastSeenAt: number | null,
): BotMining | null {
  const ext: BotExtraction | null | undefined = telemetry?.extraction
  if (!ext || !ext.items?.length || telemetry?.status === 'docked') return null
  if (lastSeenAt != null && lastSeenAt - ext.at > MINING_STALE_MS) return null
  const got = ext.items.filter((i) => i.amount > 0)
  const active = got
    .filter((i) => i.rate > 0)
    .sort((a, b) => Number(isWasteRock(a.code)) - Number(isWasteRock(b.code)) || b.rate - a.rate)
  const earlier = got.filter((i) => !(i.rate > 0)).sort((a, b) => b.amount - a.amount)
  const missed = ext.items.filter((i) => (i.missed ?? 0) > 0)
  if (active.length === 0 && earlier.length === 0) return null
  return { startedAt: ext.startedAt, at: ext.at, active, earlier, missed }
}

/** Hozir qazilayotganlar soatiga qancha tushiradi, ₣ ({@link tripValue}); xaridor topilmasa null. */
export function miningValuePerHour(mining: BotMining, sale: SaleRevenue): number | null {
  return tripValue(mining.active.map((i) => ({ code: i.code, kg: i.rate })), sale)
}

/**
 * Seans davomiyligi (ms) `now` paytida: oxirgi qadamdagi qiymat + undan beri o'tgan vaqt
 * (`TIMER_LEAD_MS` gacha — recorder va brauzer soatlari farq qilsa taymer qochib ketmasin).
 * `running = false` — seans to'xtagan, oxirgi qiymat.
 */
export function miningElapsed(mining: BotMining, now: number, running: boolean): number {
  const base = Math.max(0, mining.at - mining.startedAt)
  if (!running) return base
  return base + Math.min(TIMER_LEAD_MS, Math.max(0, now - mining.at))
}

/** O'yindagidek: "06:18", soatdan oshsa "1:02:03". */
export function formatMiningDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/** Tezlik (soatiga): 10 dan katta — butun, kichigi — 1 kasr. */
export function formatMiningRate(perHour: number, locale: string): string {
  const digits = perHour >= 10 ? 0 : 1
  return perHour.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/**
 * Bot yukining faqat bir qismi ma'lummi. O'yin to'liq ro'yxatni kirishda yuboradi: recorder keyin ishga tushgan
 * bo'lsa, oldin yig'ilganini bilmaydi va buni `cargoFull` bilan aytadi. Eski recorder aytmaydi — unda trum
 * og'irligiga qaraymiz: bo'sh jins va metallar trumda yengilroq sanaladi, ya'ni to'liq ro'yxat yig'indisi trum
 * og'irligidan kam bo'lolmaydi. Dona itemlar (modul, blok) vazni noma'lum — ular bo'lsa xulosa yo'q.
 */
export function cargoPartial(telemetry: BotTelemetry): boolean {
  const cargo = telemetry.cargo?.filter((c) => c.amount > 0) ?? []
  if (cargo.length === 0) return false
  if (telemetry.cargoFull != null) return !telemetry.cargoFull
  if (telemetry.cargoKg == null || !cargo.every((c) => isMineral(c.code))) return false
  return telemetry.cargoKg > cargo.reduce((s, c) => s + c.amount, 0) * 1.02 + 5
}

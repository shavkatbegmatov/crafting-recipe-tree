import type { Contract, ContractRequirement, SaveContractPayload } from '../api/contracts'
import { roundQty } from './decimal'

const HOUR_MS = 60 * 60 * 1000
/** Shundan kam vaqt qolsa muddat "yaqin" deb belgilanadi. */
export const SOON_MS = 24 * HOUR_MS

/** Hali topshirilishi kerak bo'lgan miqdor (manfiy bo'lmaydi). */
export function remainingOf(r: ContractRequirement): number {
  return Math.max(0, roundQty(r.requiredQuantity - r.deliveredQuantity))
}

/**
 * Umumiy bajarilish (0..1): har bir talabning ulushi o'rtachasi. Miqdorlar har xil
 * o'lchamda (27.08 suv va 5 blok), shuning uchun yig'indi emas, ulushlar o'rtachasi olinadi.
 */
export function contractProgress(c: Pick<Contract, 'requirements'>): number {
  if (c.requirements.length === 0) return 0
  const sum = c.requirements.reduce(
    (acc, r) => acc + (r.requiredQuantity > 0 ? Math.min(1, r.deliveredQuantity / r.requiredQuantity) : 1),
    0,
  )
  return sum / c.requirements.length
}

export type DeadlineStatus = 'none' | 'ok' | 'soon' | 'expired'

export function deadlineStatus(deadline: string | null, now: number): DeadlineStatus {
  if (!deadline) return 'none'
  const left = Date.parse(deadline) - now
  if (Number.isNaN(left)) return 'none'
  if (left <= 0) return 'expired'
  if (left < SOON_MS) return 'soon'
  return 'ok'
}

export type ContractState = 'active' | 'expired' | 'completed'

export function contractState(c: Contract, now: number): ContractState {
  if (c.completed) return 'completed'
  return deadlineStatus(c.deadline, now) === 'expired' ? 'expired' : 'active'
}

/** Qolgan vaqt bo'laklari (UI matnga aylantiradi). Muddat o'tgan bo'lsa — null. */
export function timeLeftParts(deadline: string, now: number): { days: number; hours: number; minutes: number } | null {
  const left = Date.parse(deadline) - now
  if (Number.isNaN(left) || left <= 0) return null
  const totalMinutes = Math.floor(left / 60_000)
  return {
    days: Math.floor(totalMinutes / (24 * 60)),
    hours: Math.floor((totalMinutes % (24 * 60)) / 60),
    minutes: totalMinutes % 60,
  }
}

/** Har bir holat ichida backend tartibi (yaqin muddat avval) saqlanadi. */
export function groupContracts(list: Contract[], now: number): Record<ContractState, Contract[]> {
  const groups: Record<ContractState, Contract[]> = { active: [], expired: [], completed: [] }
  for (const c of list) groups[contractState(c, now)].push(c)
  return groups
}

/** Kalkulyator uchun: faqat hali topshirilmagan qoldiqlar. */
export function toCalculatorItems(c: Pick<Contract, 'requirements'>): { id: number; quantity: number }[] {
  return c.requirements
    .map((r) => ({ id: r.itemId, quantity: remainingOf(r) }))
    .filter((it) => it.quantity > 0)
}

/** Kontraktni saqlash so'roviga aylantiradi (progress yangilanganda to'liq PUT yuboriladi). */
export function toPayload(c: Contract, requirements: ContractRequirement[] = c.requirements): SaveContractPayload {
  return {
    corporation: c.corporation,
    title: c.title,
    project: c.project,
    referenceCode: c.referenceCode,
    reward: c.reward,
    deadline: c.deadline,
    notes: c.notes,
    requirements: requirements.map((r) => ({
      itemId: r.itemId,
      requiredQuantity: r.requiredQuantity,
      deliveredQuantity: r.deliveredQuantity,
    })),
  }
}

/** ISO vaqt → `<input type="datetime-local">` qiymati (foydalanuvchining mahalliy vaqtida). */
export function isoToLocalInput(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** `<input type="datetime-local">` qiymati (mahalliy vaqt) → ISO (UTC). Bo'sh → null. */
export function localInputToIso(value: string): string | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

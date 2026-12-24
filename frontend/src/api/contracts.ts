import client from './client'

export interface ContractRequirement {
  itemId: number
  requiredQuantity: number
  deliveredQuantity: number
}

/** O'yindagi kontrakt (masalan, MAREX — "Тормозная секция"). Har versiyaning o'z kontraktlari bor. */
export interface Contract {
  id: number
  corporation: string | null
  title: string
  project: string | null
  referenceCode: string | null
  reward: number | null
  /** ISO-8601 (UTC), masalan "2026-12-06T08:00:00Z". */
  deadline: string | null
  notes: string | null
  completed: boolean
  createdAt: string
  updatedAt: string
  requirements: ContractRequirement[]
}

export interface SaveContractPayload {
  corporation: string | null
  title: string
  project: string | null
  referenceCode: string | null
  reward: number | null
  deadline: string | null
  notes: string | null
  requirements: ContractRequirement[]
}

const versionParams = (version?: string) => (version ? { version } : undefined)

/** Mening kontraktlarim (yaqin muddat avval). */
export async function fetchContracts(version?: string): Promise<Contract[]> {
  const { data } = await client.get('/contracts', { params: versionParams(version) })
  return data
}

export async function createContract(payload: SaveContractPayload, version?: string): Promise<Contract> {
  const { data } = await client.post('/contracts', payload, { params: versionParams(version) })
  return data
}

/** To'liq yangilash — topshirish progressi ham shu orqali saqlanadi. */
export async function updateContract(id: number, payload: SaveContractPayload): Promise<Contract> {
  const { data } = await client.put(`/contracts/${id}`, payload)
  return data
}

export interface ContractDeadlineParams {
  contractId: number
  corporation: string | null
  /** O'yindan kelgan kontraktda nom to'rt tilda (`titleUz`, …), qo'lda kiritilganida — faqat `title`. */
  title: string
  titleUz?: string
  titleEn?: string
  titleUzCyr?: string
  stage: string
  minutesLeft: number
  progressPct: number
  remainingItems: number
}

export function parseContractDeadlineParams(raw?: string | null): ContractDeadlineParams | null {
  if (!raw) return null
  try {
    const p = JSON.parse(raw)
    if (!p || typeof p.title !== 'string' || typeof p.minutesLeft !== 'number') return null
    return {
      contractId: typeof p.contractId === 'number' ? p.contractId : 0,
      corporation: typeof p.corporation === 'string' && p.corporation.trim() ? p.corporation.trim() : null,
      title: p.title,
      ...(['titleUz', 'titleEn', 'titleUzCyr'] as const).reduce<Partial<ContractDeadlineParams>>(
        (acc, k) => (typeof p[k] === 'string' ? { ...acc, [k]: p[k] } : acc), {}),
      stage: typeof p.stage === 'string' ? p.stage : '24h',
      minutesLeft: p.minutesLeft,
      progressPct: typeof p.progressPct === 'number' ? p.progressPct : 0,
      remainingItems: typeof p.remainingItems === 'number' ? p.remainingItems : 1,
    }
  } catch {
    return null
  }
}

export async function deleteContract(id: number): Promise<void> {
  await client.delete(`/contracts/${id}`)
}

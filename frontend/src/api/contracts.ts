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

export async function deleteContract(id: number): Promise<void> {
  await client.delete(`/contracts/${id}`)
}

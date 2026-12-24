import client from './client'

/** Nom to'rt tilda — `getField(x, 'name')` bilan o'qiladi. */
export interface GameName {
  name: string
  nameUz: string
  nameEn: string
  nameUzCyr: string
}

export interface GameContractStage {
  /** Marex, Valtera, Clarion — hamma tilda bir xil yoziladi. */
  company: string
  project: string
  projectName: GameName
  template: string
  templateName: GameName
  /** Nima qilish kerakligi (faqat tanishuv kontraktlarida). */
  hint: GameName | null
  number: number
}

export interface GameRequirement {
  code: string
  itemId: number | null
  /** Dona (aks holda kg). */
  pieces: boolean
  required: number
  delivered: number
}

export interface GameZone {
  x: number
  y: number
}

export interface GameContractOffer {
  stage: GameContractStage
  requirements: GameRequirement[]
  reward: number
  progressDelta: number
  /** Loyiha bosqichi (hamma o'yinchilar bilan birga). */
  progress: number
  cap: number
  zone: GameZone | null
  fromBaseStorage: boolean
  durationSeconds: number | null
  objectiveTarget: number
}

export interface GameContractCheck {
  kind: string
  item: string | null
  fed: number
  done: boolean
  count: number
  progress: number
}

export interface GameActiveContract {
  stage: GameContractStage
  instanceId: string
  requirements: GameRequirement[]
  reward: number
  progressDelta: number
  progress: number
  cap: number
  zone: GameZone | null
  acceptedAt: string | null
  expiresAt: string | null
  deliveredCount: number
  deliveredFed: number
  bonusCoef: number
  fromBaseStorage: boolean
  /** None | Base | Box | Burn — bekor qilinsa topshirilgani nima bo'lishi. */
  cancelRefund: string | null
  objectiveProgress: number
  objectiveTarget: number
  checklist: GameContractCheck[]
  claimable: boolean
  progressPct: number
}

export interface GameCompanyShare {
  code: string
  total: number
  mine: number
}

export interface GameShiftBonus {
  available: boolean
  readyAt: string | null
  coef: number
}

/** O'yindagi kontraktlarim. `capturedAt` null — recorder hali yubormagan. */
export interface GameContracts {
  capturedAt: string | null
  offers: GameContractOffer[]
  active: GameActiveContract[]
  companies: GameCompanyShare[]
  seasonBoundary: string | null
  seasonEnd: string | null
  bonus: GameShiftBonus
}

export async function fetchGameContracts(): Promise<GameContracts> {
  const { data } = await client.get('/contracts/game')
  return data
}

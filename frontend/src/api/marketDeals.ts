import client from './client'

export interface MarketDealRow {
  id: number
  orderId: string | null
  baseId: string | null
  hub: string | null
  code: string
  itemId: number | null
  name: string | null
  nameUz: string | null
  nameEn: string | null
  nameUzCyr: string | null
  imageUrl: string | null
  pieces: boolean
  side: 'ask' | 'bid'
  qty: number
  price: number
  total: number
  cashback: number
  balance: number | null
  exact: boolean
  manual: boolean
  note: string | null
  dealtAt: string
}

export interface MarketDealSummary {
  totalCount: number
  sellCount: number
  buyCount: number
  soldTotal: number
  boughtTotal: number
  cashbackTotal: number
  netTotal: number
}

export interface MarketDealItemSummary {
  code: string
  itemId: number | null
  name: string | null
  nameUz: string | null
  nameEn: string | null
  nameUzCyr: string | null
  imageUrl: string | null
  pieces: boolean
  sellCount: number
  soldQty: number
  soldTotal: number
  avgSellPrice: number | null
  buyCount: number
  boughtQty: number
  boughtTotal: number
  avgBuyPrice: number | null
  cashbackTotal: number
  netTotal: number
}

export interface MarketDealHistory {
  summary: MarketDealSummary
  deals: MarketDealRow[]
  byItem: MarketDealItemSummary[]
}

export interface ManualMarketDealInput {
  code: string
  side: 'ask' | 'bid'
  qty: number
  price: number
  total?: number
  cashback?: number
  baseId?: string | null
  baseName?: string | null
  note?: string | null
}

export async function fetchMarketDealHistory(params?: {
  days?: number
  side?: 'ask' | 'bid'
  baseId?: string
}): Promise<MarketDealHistory> {
  const { data } = await client.get('/market/deals', { params })
  return data
}

export async function createManualMarketDeal(body: ManualMarketDealInput): Promise<MarketDealRow> {
  const { data } = await client.post('/market/deals/manual', body)
  return data
}

export async function deleteMarketDeal(id: number): Promise<void> {
  await client.delete(`/market/deals/${id}`)
}

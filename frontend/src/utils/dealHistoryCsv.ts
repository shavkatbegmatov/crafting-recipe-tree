import type { MarketDealRow } from '../api/marketDeals'

function csvCell(value: string | number | boolean | null | undefined): string {
  const s = value == null ? '' : String(value)
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

/** Oldi-sotdi jadvalini UTF-8 BOM bilan CSV satriga aylantiradi (Excel uchun). */
export function dealsToCsv(
  rows: MarketDealRow[],
  nameOf: (row: MarketDealRow) => string,
): string {
  const header = ['date', 'side', 'item', 'code', 'hub', 'qty', 'unit', 'price', 'total', 'cashback', 'balance', 'source', 'note']
  const lines = [header.join(',')]
  for (const r of rows) {
    lines.push([
      r.dealtAt,
      r.side === 'ask' ? 'sell' : 'buy',
      nameOf(r),
      r.code,
      r.hub ?? r.baseId ?? '',
      r.qty,
      r.pieces ? 'pcs' : 'kg',
      r.price,
      r.total,
      r.cashback,
      r.balance ?? '',
      r.manual ? 'manual' : (r.exact ? 'live' : 'snapshot'),
      r.note ?? '',
    ].map(csvCell).join(','))
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function downloadDealsCsv(
  rows: MarketDealRow[],
  nameOf: (row: MarketDealRow) => string,
  filename = 'erz-market-deals.csv',
): void {
  const blob = new Blob([dealsToCsv(rows, nameOf)], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

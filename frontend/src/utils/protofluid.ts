import { cellKey } from './mapCells'
import type { CellAt } from './mapTiling'

export const PROTOFLUID = 45
/** Ko'lmak atrofida shuncha hujayradagi turgan jinslar hisobga olinadi. */
const RADIUS = 24
/** Shundan kam jins hujayrasi — taxmin uchun ma'lumot yetarli emas. */
const MIN_CELLS = 10
/** Shuncha ulushi bor jinslargina aytiladi. */
const MIN_SHARE = 0.15
/** Ko'lmakning hisobga olinadigan qismi (hujayra) — juda kattasida ham tez bo'lsin. */
const MAX_POOL = 4096
/** Qaziladigan oddiy jinslar (17–31): эгидоскала (15) va импактит (16) qayta o'smaydi. */
const isRock = (c: number | null | undefined): c is number => c != null && c >= 17 && c <= 31

/**
 * Protofluid o'rnida paydo bo'ladigan jinslar (`map.cell.*` kalitlari, ko'pidan). O'yinda bir joyda doim bir
 * xil jinslar qayta chiqadi, shuning uchun atrofda hozir turgani — eng yaxshi belgi: xarita tarixidagi 51
 * hodisada yangi jinsning 99% i shu ro'yxatdan chiqqan, aytilgan rudalarning 90% i to'g'ri (hammasi Карпо'da —
 * boshqa sputniklarda hali kuzatilmagan). `null` — hujayra protofluid emas yoki atrofda ma'lumot kam.
 */
export function protofluidForecast(cellAt: CellAt, x: number, y: number): string[] | null {
  if (cellAt(x, y) !== PROTOFLUID) return null
  const pool = new Set([`${x},${y}`])
  const queue: [number, number][] = [[x, y]]
  let [x0, y0, x1, y1] = [x, y, x, y]
  for (let head = 0; head < queue.length && queue.length < MAX_POOL; head++) {
    const [cx, cy] = queue[head]
    x0 = Math.min(x0, cx)
    x1 = Math.max(x1, cx)
    y0 = Math.min(y0, cy)
    y1 = Math.max(y1, cy)
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      const k = `${nx},${ny}`
      if (cellAt(nx, ny) !== PROTOFLUID || pool.has(k)) continue
      pool.add(k)
      queue.push([nx, ny])
    }
  }
  const counts = new Map<number, number>()
  let total = 0
  for (let cy = y0 - RADIUS; cy <= y1 + RADIUS; cy++) {
    for (let cx = x0 - RADIUS; cx <= x1 + RADIUS; cx++) {
      const c = cellAt(cx, cy)
      if (!isRock(c)) continue
      counts.set(c, (counts.get(c) ?? 0) + 1)
      total++
    }
  }
  if (total < MIN_CELLS) return null
  const likely = [...counts]
    .filter(([, n]) => n / total >= MIN_SHARE)
    .sort((a, b) => b[1] - a[1])
    .map(([c]) => cellKey(c))
  // jinslar juda aralash — hech biri ajralib turmaydi
  return likely.length ? likely : null
}

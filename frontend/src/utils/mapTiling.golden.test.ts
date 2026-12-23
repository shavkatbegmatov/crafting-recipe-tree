import { describe, expect, it } from 'vitest'
import { resolveTile, type TileShape } from './mapTiling'

/**
 * Bloklarni backend ham topadi (`MapTiling.java`, `/map/blocks`). Ikkalasi bir xil hisoblashini shu sonlar
 * ushlab turadi: bir xil soxta xarita, bir xil natija — `MapTilingTest.java` da ham shular.
 */
const GOLDEN: Record<string, [number, number]> = {
  '4x3': [302, 81_003],
  '3x2': [3735, 517_195],
  '2x2': [3429, 229_927],
  '2x1': [9024, 103_881],
}
const SIDE = 256

function cells(): Uint8Array {
  const out = new Uint8Array(SIDE * SIDE)
  let seed = 20261224
  for (let i = 0; i < out.length; i++) {
    seed = Number((BigInt(seed) * 1103515245n + 12345n) & 0x7fffffffn)
    out[i] = (seed >> 16) % 100 < 6 ? 1 : 25
  }
  return out
}

describe('mapTiling: backend bilan bir xil', () => {
  it('bloklar soni va joylari', () => {
    const map = cells()
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= SIDE || y >= SIDE ? null : map[y * SIDE + x])
    const shapes = new Set<TileShape>(['4x3', '3x2', '2x2', '2x1'])
    const found = new Map<string, string>()
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        if (at(x, y) !== 25) continue
        const t = resolveTile(at, x, y, shapes)
        if (t.shape !== '1x1') found.set(`${t.shape}:${t.x},${t.y}`, [t.x, t.y, t.w, t.h].join())
      }
    }
    const sums: Record<string, [number, number]> = {}
    for (const [k, v] of found) {
      const [x, y, w, h] = v.split(',').map(Number)
      const s = (sums[k.slice(0, 3)] ??= [0, 0])
      s[0]++
      s[1] = (s[1] + x * 31 + y * 1009 + w * 7 + h * 13) % 1_000_003
    }
    expect(sums).toEqual(GOLDEN)
  })
})

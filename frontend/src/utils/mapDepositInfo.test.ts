import { describe, it, expect } from 'vitest'
import { CHUNK } from './mapCells'
import { detectPatchFormation, rockDepositInfo, rockDepositInfoByKey } from './mapDepositInfo'

function emptyLayer(v = 11): Uint8Array {
  return new Uint8Array(CHUNK * CHUNK).fill(v)
}

function fillRect(buf: Uint8Array, x0: number, y0: number, w: number, h: number, code: number) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      buf[(y0 + dy) * CHUNK + (x0 + dx)] = code
    }
  }
}

describe('mapDepositInfo', () => {
  it('kod va kalit bo\'yicha ruda va jila ma\'lumotlarini qaytaradi', () => {
    const sil = rockDepositInfo(24)
    expect(sil?.key).toBe('silicateRock')
    expect(sil?.mainOre).toBe('Alumite')
    expect(sil?.formations.map((f) => `${f.shape}:${f.oreCode}`)).toEqual([
      '2x1:Alumite',
      '2x2:Quartz',
      '3x2:Beryl',
      '4x3:Zircon',
    ])
    expect(rockDepositInfoByKey('denseOre')?.mainOre).toBe('MagneticMass')
    expect(rockDepositInfo(11)).toBeNull()
  })

  it('tutash hujayralardan eng yuqori mos kon to\'rtburchagini (2x1..4x3) aniqlaydi', () => {
    const vis = emptyLayer(1)
    const ter = emptyLayer(16) // Regolith
    // 2x1 alumite vein at (4, 4)-(5, 4)
    fillRect(ter, 4, 4, 2, 1, 24)
    expect(detectPatchFormation(ter, vis, 4, 4)).toEqual({
      shape: '2x1',
      kindKey: 'alumiteVein',
      oreCode: 'Alumite',
    })

    // 4x3 rare alumite zircon bed at (10, 10)
    fillRect(ter, 10, 10, 4, 3, 24)
    expect(detectPatchFormation(ter, vis, 12, 11)).toEqual({
      shape: '4x3',
      kindKey: 'alumiteBed',
      oreCode: 'Zircon',
    })

    // Single isolated cell gives null
    ter[20 * CHUNK + 20] = 24
    expect(detectPatchFormation(ter, vis, 20, 20)).toBeNull()
  })
})

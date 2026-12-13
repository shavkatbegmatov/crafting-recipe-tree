import { describe, it, expect } from 'vitest'
import {
  BACKGROUND, CELLS, SPACE_COLOR, cellKey, codesMask, decodeBase64, knownCell, maskCodes, overviewColor,
  paintChunk, paintColor,
} from './mapCells'
import {
  clampScale, fitBounds, fitView, mapClusters, MAX_SCALE, occupiedTiles, parseView, scaleBar, visibleTiles,
  zoomAt,
} from './mapView'

const geology = { mode: 'geology' as const, highlight: new Set<number>() }

describe('mapCells', () => {
  it('kod nomlari va noma\'lum kod', () => {
    expect(cellKey(23)).toBe('denseOre')
    expect(cellKey(35)).toBe('structure')
    expect(cellKey(11)).toBe('space')
    expect(cellKey(99)).toBe('unknown')
  })

  it('ochilgan hujayrada o\'yinchi ko\'rgan qiymat ustun', () => {
    expect(knownCell(25, 26)).toBe(26)
    expect(knownCell(25, 1)).toBe(25)
    expect(knownCell(11, 7)).toBe(11)
  })

  it('maska: bit = kod - 14, qaytarib olish', () => {
    expect(codesMask([14])).toBe(1)
    expect(codesMask([23, 44, 11, 7])).toBe((1 << 9) | (1 << 30))
    expect(maskCodes(codesMask([16, 28, 44]))).toEqual([16, 28, 44])
  })

  it('base64 dekodlash', () => {
    expect([...decodeBase64('AQIDBA==')]).toEqual([1, 2, 3, 4])
  })

  it('rejimlar: ochilmagan geologiyada xira, "ochilgan" rejimida tuman', () => {
    const open = paintColor(23, 23, geology)
    const hidden = paintColor(23, 1, geology)
    const fog = paintColor(23, 1, { mode: 'explored', highlight: new Set() })
    expect(open).toEqual([245, 135, 35])
    expect(hidden![0]).toBeLessThan(open![0])
    expect(fog).not.toEqual(hidden)
    expect(paintColor(11, 7, geology)).toEqual(SPACE_COLOR)
    expect(paintColor(0, 1, geology)).toBeNull()
  })

  it('ajratish: tanlangan jins o\'z rangida, qolgani kulrang, fazo — fon', () => {
    const hl = { mode: 'geology' as const, highlight: new Set([23]) }
    expect(paintColor(23, 1, hl)).toEqual([245, 135, 35])
    const other = paintColor(26, 26, hl)!
    expect(other[0]).toBeCloseTo(other[1], 0)
    expect(paintColor(11, 7, hl)).toEqual(BACKGROUND)
  })

  it('chunk piksellari to\'g\'ri joyga yoziladi', () => {
    const terrain = new Uint8Array(CELLS).fill(11)
    const visible = new Uint8Array(CELLS).fill(7)
    terrain[33] = 23            // (1, 1)
    visible[33] = 23
    const stride = 64
    const out = new Uint8ClampedArray(stride * 64 * 4)
    paintChunk(out, stride, 32, 0, terrain, visible, geology)
    const p = ((1 * stride) + 32 + 1) * 4
    expect([...out.slice(p, p + 4)]).toEqual([245, 135, 35, 255])
    expect(out[3]).toBe(0)      // chunk'dan tashqari — shaffof
  })

  it('relyef: tunnel ustidagi jins qirrasi soyada, tagidagisi yorug\', tunnelga soya tushadi', () => {
    const terrain = new Uint8Array(CELLS).fill(23)
    const visible = new Uint8Array(CELLS).fill(23)
    const hole = 5 * 32 + 5
    terrain[hole] = 11
    visible[hole] = 7
    const out = new Uint8ClampedArray(32 * 32 * 4)
    const relief = { ...geology, relief: true }
    paintChunk(out, 32, 0, 0, terrain, visible, relief)
    const g = (x: number, y: number) => out[(y * 32 + x) * 4 + 1]   // yashil kanal (asl qiymati 135)
    expect(g(5, 6)).toBeGreaterThan(145)         // tunnel tagidagi jins — yuqori qirra yorug'
    expect(g(5, 4)).toBeLessThan(105)            // tunnel ustidagi jins — pastki qirra soyada
    expect(g(20, 20)).toBeGreaterThanOrEqual(128) // ichkarisi — faqat yengil tekstura
    expect(g(20, 20)).toBeLessThanOrEqual(142)
    expect(g(5, 5)).toBeLessThan(SPACE_COLOR[1])  // tunnelga soya tushadi
    // barqaror: qayta chizilsa — xuddi shu
    const again = new Uint8ClampedArray(out.length)
    paintChunk(again, 32, 0, 0, terrain, visible, relief)
    expect([...again]).toEqual([...out])
  })

  it('overview: ajratilgan jins bor chunk shu jins rangida', () => {
    const mask = codesMask([26])
    expect(overviewColor(23, 50, codesMask([23, 26]), geology, mask)).toEqual([75, 150, 240])
    expect(overviewColor(23, 100, codesMask([23]), geology, 0)).toEqual([245, 135, 35])
  })
})

describe('mapView', () => {
  it('masshtab chegarasi', () => {
    expect(clampScale(1000)).toBe(MAX_SCALE)
  })

  it('masshtab chizg\'ichi: 1·2·5 × 10ⁿ, 130 px dan oshmaydi, eng yaqinida kamida 5', () => {
    expect(scaleBar(MAX_SCALE)).toEqual({ n: 5, px: 5 * MAX_SCALE })
    expect(scaleBar(1)).toEqual({ n: 100, px: 100 })
    expect(scaleBar(0.004).n).toBe(20000)
    for (const s of [0.004, 0.03, 0.75, 1.38, 6, 24]) {
      const b = scaleBar(s)
      expect(b.px).toBeLessThanOrEqual(130)
      expect(b.px).toBeGreaterThanOrEqual(48)
    }
  })

  it('zoomAt kursor ostidagi nuqtani joyida qoldiradi', () => {
    const v = { x: 100, y: 200, s: 1 }
    const z = zoomAt(v, 2, 300, 100, 400, 400)
    // oldin (300, 100) ekran nuqtasi dunyoda (200, 100) edi
    expect(z.x + (300 - 200) / z.s).toBeCloseTo(200)
    expect(z.y + (100 - 200) / z.s).toBeCloseTo(100)
    expect(z.s).toBe(2)
  })

  it('fitView barcha chunk\'larni sig\'diradi', () => {
    const v = fitView([[10, 20, 0, 0, 0], [11, 21, 0, 0, 0]], 640, 640)!
    expect(v.x).toBe(352)       // (10..11) * 32 o'rtasi
    expect(v.y).toBe(672)
    expect(v.s * 64).toBeLessThanOrEqual(640)
    expect(fitView([], 100, 100)).toBeNull()
  })

  it('ko\'rinadigan tile\'lar: faqat chunk\'i borlari, markazdan boshlab', () => {
    const occupied = occupiedTiles([[0, 0], [16, 0], [40, 40]])
    const v = { x: 16 * 32, y: 8 * 32, s: 1 }
    const tiles = visibleTiles(v, 1200, 600, occupied)
    expect(tiles).toEqual([[0, 0], [1, 0]].sort((a, b) =>
      Math.abs((a[0] + 0.5) * 512 - v.x) - Math.abs((b[0] + 0.5) * 512 - v.x)))
    expect(visibleTiles(v, 1200, 600, occupied, 1)).toHaveLength(1)
  })

  it('hududlar: qo\'shni tile\'lar bitta guruh, uzoqdagisi alohida, kattasi birinchi', () => {
    const chunks = [[100, 100], [101, 100], [117, 116], [300, 300]]
    const cl = mapClusters(chunks)
    expect(cl).toHaveLength(2)
    expect(cl[0]).toEqual({ x0: 100, y0: 100, x1: 117, y1: 116, count: 3 })
    expect(cl[1]).toEqual({ x0: 300, y0: 300, x1: 300, y1: 300, count: 1 })
    expect(mapClusters([])).toEqual([])
  })

  it('fitBounds hududni markazlaydi', () => {
    const v = fitBounds({ x0: 0, y0: 0, x1: 1, y1: 0 }, 640, 320)
    expect(v.x).toBe(32)
    expect(v.y).toBe(16)
  })

  it('URL ko\'rinishi', () => {
    expect(parseView('10', '20', '1.5')).toEqual({ x: 10, y: 20, s: 1.5 })
    expect(parseView('a', '20', '1')).toBeNull()
    expect(parseView('1', '2', '0')).toBeNull()
    expect(parseView(null, '2', '1')).toBeNull()
  })
})

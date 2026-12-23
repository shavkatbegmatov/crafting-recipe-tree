import { describe, it, expect } from 'vitest'
import {
  BACKGROUND, CELLS, CELL_GROUPS, SPACE_COLOR, cellColor, cellFlags, cellKey, codesMask, decodeBase64,
  floorColor,
  knownCell, maskCodes, nearColor, overviewColor, paintChunk, paintColor, vividColor,
} from './mapCells'
import {
  clampScale, fitBounds, fitView, mapClusters, MAX_SCALE, nearLevel, occupiedTiles, parseView, scaleBar, visibleTiles,
  zoomAt,
} from './mapView'

const geology = { mode: 'geology' as const, highlight: new Set<number>() }
const DENSE = cellColor(24)!

describe('mapCells', () => {
  it('kod nomlari va noma\'lum kod', () => {
    expect(cellKey(24)).toBe('denseOre')
    expect(cellKey(31)).toBe('reactiveSulfide')
    expect(cellKey(35)).toBe('structure')
    expect(cellKey(45)).toBe('protofluid')
    expect(cellKey(11)).toBe('space')
    expect(cellKey(99)).toBe('unknown')
  })

  it('jins kodlari o\'yindagi Cell enum tartibida (Empty = 1 hisobga olingan)', () => {
    const order = [
      'tectonicMass', 'metallicCrust', 'regolith', 'chondrite', 'breccia', 'sinterCrust', 'sulfideRock',
      'metallicRock', 'phosphateRock', 'denseOre', 'silicateRock', 'consolidatedRock', 'waterIce',
      'carbonaceousRock', 'cryoIce', 'pressurizedIce', 'reactiveSulfide',
    ]
    expect(order.map((_, i) => cellKey(15 + i))).toEqual(order)
    // har kod faqat bitta guruhda
    const codes = CELL_GROUPS.flatMap((g) => g.codes)
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('jins turgan hujayrada old qatlam ustun, bo\'sh va qorong\'ida — orqa qatlam', () => {
    expect(knownCell(25, 26)).toBe(26)
    expect(knownCell(25, 1)).toBe(25)
    expect(knownCell(11, 7)).toBe(11)
  })

  it('maska: bit = kod - 15 (backend bilan bir xil), Protofluid ham sig\'adi, qaytarib olish', () => {
    expect(codesMask([15])).toBe(1)
    expect(codesMask([24, 45, 11, 7])).toBe((1 << 9) | (1 << 30))
    expect(maskCodes(codesMask([17, 29, 45]))).toEqual([17, 29, 45])
    // legendadagi har bir jins maskaga sig'adi
    for (const g of CELL_GROUPS) expect(codesMask(g.codes)).toBeGreaterThan(0)
  })

  it('base64 dekodlash', () => {
    expect([...decodeBase64('AQIDBA==')]).toEqual([1, 2, 3, 4])
  })

  it('bo\'sh hujayra geologiyada tunnel tubi, "qolgan jins" rejimida tuman', () => {
    const rock = paintColor(24, 24, geology)
    const tunnel = paintColor(24, 1, geology)
    const fog = paintColor(24, 1, { mode: 'explored', highlight: new Set() })
    expect(rock).toEqual(DENSE)
    expect(tunnel).toEqual(floorColor(24))
    expect(tunnel![0]).toBeLessThan(rock![0])
    expect(fog).not.toEqual(tunnel)
    expect(paintColor(11, 7, geology)).toEqual(SPACE_COLOR)
    expect(paintColor(11, 1, geology)).toEqual(floorColor(11))
    expect(paintColor(0, 1, geology)).toBeNull()
  })

  it('ajratish: tanlangan jins yorqin tusda, qolgani kulrang, fazo — fon', () => {
    const hl = { mode: 'geology' as const, highlight: new Set([24]) }
    expect(paintColor(24, 24, hl)).toEqual(vividColor(DENSE))
    // qazib bo'lingan joyda jins yo'q — ajratilmaydi
    expect(paintColor(24, 1, hl)![0]).toBeLessThan(30)
    const other = paintColor(27, 27, hl)!
    expect(other[0]).toBeCloseTo(other[1], 0)
    expect(paintColor(11, 7, hl)).toEqual(BACKGROUND)
  })

  it('yorqin rang: tusi o\'sha, eng qorong\'i jins ham ko\'rinadi', () => {
    for (const g of CELL_GROUPS) {
      const v = vividColor(g.color)
      expect(Math.max(...v)).toBe(225)
      const k = 225 / Math.max(...g.color)
      v.forEach((ch, i) => expect(Math.abs(ch - g.color[i] * k)).toBeLessThanOrEqual(0.5))
    }
  })

  it('yaqindan: jins yorqinroq (tusi o\'sha), tunnel, qorong\'ilik va ajratish o\'zgarmaydi', () => {
    const near = { ...geology, near: 1 }
    for (const g of CELL_GROUPS) {
      const n = nearColor(g)
      n.forEach((ch, i) => expect(ch).toBeGreaterThanOrEqual(g.color[i]))
      expect(Math.max(...n)).toBeLessThanOrEqual(200)
      // eng kuchli kanal o'sha qoladi — jins boshqa jinsga o'xshab qolmaydi
      expect(g.color[n.indexOf(Math.max(...n))]).toBe(Math.max(...g.color))
      for (const code of g.codes) expect(paintColor(code, code, near)).toEqual(n)
    }
    const half = paintColor(25, 25, { ...geology, near: 0.5 })!
    expect(half[0]).toBeGreaterThan(cellColor(25)![0])
    expect(half[0]).toBeLessThan(paintColor(25, 25, near)![0])
    expect(paintColor(25, 25, { ...geology, near: 0 })).toEqual(cellColor(25))
    expect(paintColor(24, 1, near)).toEqual(floorColor(24))
    expect(paintColor(11, 7, near)).toEqual(SPACE_COLOR)
    const hl = { ...geology, highlight: new Set([24]) }
    for (const c of [24, 25]) expect(paintColor(c, c, { ...hl, near: 1 })).toEqual(paintColor(c, c, hl))
  })

  it('och jins qirrasi oqarmaydi: yorug\', lekin tusi saqlanadi', () => {
    const terrain = new Uint8Array(CELLS).fill(27)
    const visible = new Uint8Array(CELLS).fill(27)
    visible[5 * 32 + 5] = 1
    const out = new Uint8ClampedArray(CELLS * 4)
    paintChunk(out, 32, 0, 0, terrain, visible, { ...geology, relief: true, near: 1 })
    const [r, g, b] = out.slice((4 * 32 + 5) * 4)            // bo'sh hujayraning tepasidagi qirra
    const base = nearColor(CELL_GROUPS.find((x) => x.key === 'waterIce')!)
    expect(b).toBeGreaterThan(base[2] * 1.05)
    expect(b).toBeLessThanOrEqual(225)
    expect(r / b).toBeCloseTo(base[0] / base[2], 1)
    expect(g / b).toBeCloseTo(base[1] / base[2], 1)
  })

  it('chunk piksellari to\'g\'ri joyga yoziladi', () => {
    const terrain = new Uint8Array(CELLS).fill(11)
    const visible = new Uint8Array(CELLS).fill(7)
    terrain[33] = 24            // (1, 1)
    visible[33] = 24
    const stride = 64
    const out = new Uint8ClampedArray(stride * 64 * 4)
    paintChunk(out, stride, 32, 0, terrain, visible, geology)
    const p = ((1 * stride) + 32 + 1) * 4
    expect([...out.slice(p, p + 4)]).toEqual([...DENSE, 255])
    expect(out[3]).toBe(0)      // chunk'dan tashqari — shaffof
  })

  it('relyef: tunnelga qaragan qirra yorug\', qorong\'ilikka qaragani to\'qroq, tunnelga soya tushadi', () => {
    const terrain = new Uint8Array(CELLS).fill(25)
    const visible = new Uint8Array(CELLS).fill(25)
    visible[5 * 32 + 5] = 1                       // bitta bo'sh hujayra
    terrain[15 * 32 + 15] = 11                    // bitta qorong'i hujayra
    visible[15 * 32 + 15] = 7
    const out = new Uint8ClampedArray(32 * 32 * 4)
    const relief = { ...geology, relief: true }
    paintChunk(out, 32, 0, 0, terrain, visible, relief)
    const g = (x: number, y: number) => out[(y * 32 + x) * 4 + 1]   // yashil kanal
    const base = cellColor(25)![1]
    for (const [x, y] of [[5, 4], [5, 6], [4, 5], [6, 5]]) expect(g(x, y)).toBeGreaterThan(base * 1.12)
    for (const [x, y] of [[15, 14], [15, 16], [14, 15], [16, 15]]) expect(g(x, y)).toBeLessThan(base * 0.97)
    expect(g(25, 25)).toBeGreaterThanOrEqual(base * 0.91)  // ichkarisi — faqat yengil tekstura
    expect(g(25, 25)).toBeLessThanOrEqual(base * 1.09)
    expect(g(5, 5)).toBeLessThan(floorColor(25)[1])        // tunnelga soya tushadi
    // barqaror: qayta chizilsa — xuddi shu
    const again = new Uint8ClampedArray(out.length)
    paintChunk(again, 32, 0, 0, terrain, visible, relief)
    expect([...again]).toEqual([...out])
  })

  it('overview: ajratilgan jins bor chunk shu jins rangida', () => {
    const mask = codesMask([26])
    expect(overviewColor(24, 50, codesMask([24, 26]), geology, mask)).toEqual(vividColor(cellColor(26)!))
    expect(overviewColor(24, 0, codesMask([24]), geology, 0)).toEqual(DENSE)
    // hammasi qazib olingan chunk — tunnel tubi rangida
    expect(overviewColor(24, 100, 0, geology, 0)).toEqual(floorColor(24))
    // eng katta bit (Protofluid) ham ajratiladi
    const proto = codesMask([45])
    expect(overviewColor(24, 50, proto, geology, proto)).toEqual(vividColor(cellColor(45)!))
  })
})

describe('mapView', () => {
  it('masshtab chegarasi', () => {
    expect(clampScale(1000)).toBe(MAX_SCALE)
  })

  it('yaqindan ko\'rinish darajasi: uzoqda 0, yaqinda 1, orasida pog\'onali o\'sadi', () => {
    for (const s of [0.004, 0.75, 2]) expect(nearLevel(s)).toBe(0)
    for (const s of [6, 15.3, MAX_SCALE]) expect(nearLevel(s)).toBe(1)
    const levels = Array.from({ length: 50 }, (_, i) => nearLevel(2 + i * 0.08))
    expect(levels).toEqual([...levels].sort((a, b) => a - b))
    expect(new Set(levels).size).toBeLessThanOrEqual(5)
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

describe('cellFlags', () => {
  it('o\'yin qoidalaridagi cellProps: tunnel — yuriladi, jins — qaziladi, protofluid — faqat yuriladi', () => {
    expect(cellFlags(1)).toEqual({ walkable: true, diggable: false })
    expect(cellFlags(25)).toEqual({ walkable: false, diggable: true })
    expect(cellFlags(45)).toEqual({ walkable: true, diggable: false })
    for (const code of [15, 16]) expect(cellFlags(code)).toEqual({ walkable: false, diggable: false })
    expect(cellFlags(7)).toBeNull()
  })
})

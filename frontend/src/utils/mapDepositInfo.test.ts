import { describe, it, expect } from 'vitest'
import { CELL_GROUPS } from './mapCells'
import ru from '../i18n/locales/ru.json'
import { blockDrops, rockBlockAt, rockDepositInfo, rockDepositInfoByKey } from './mapDepositInfo'
import { resolveTile, tilingLuts, type TileShape } from './mapTiling'

const ALL = new Set<TileShape>(['2x1', '2x2', '3x2', '4x3'])
const solid = (code: number) => () => code
/** Hamma joyda `code`, faqat `holes` dagi hujayralar bo'sh (qazib olingan). */
const dug = (code: number, ...holes: [number, number][]) => (x: number, y: number) =>
  holes.some(([hx, hy]) => hx === x && hy === y) ? 1 : code

describe('mapTiling', () => {
  it('jadval o\'yindagi bilan aynan bir xil', () => {
    // GameAssembly.dll dagi jadvaldan shu qoida bilan hisoblangan FNV-1a
    let h = 0x811c9dc5
    for (const lut of tilingLuts()) {
      for (const v of lut) for (const b of [v & 255, v >> 8]) h = Math.imul(h ^ b, 0x01000193) >>> 0
    }
    expect(h).toBe(4235722297)
  })

  it('bloklar ustma-ust tushmaydi, 2×1 hamma joyni qoplaydi', () => {
    const covered = tilingLuts().map((lut) => lut.reduce((n, v) => n + (v ? 1 : 0), 0))
    expect(covered).toEqual([165 * 12, 1569 * 6, 2489 * 4, 128 * 128])
  })

  it('namuna har 128 hujayrada takrorlanadi, chetidan o\'tgan blok ham butun', () => {
    for (const [ox, oy] of [[0, 0], [128, 256], [-128, 1280]]) {
      expect(resolveTile(solid(25), ox, oy + 116, ALL)).toEqual({ shape: '4x3', x: ox - 2, y: oy + 116, w: 4, h: 3 })
      expect(resolveTile(solid(25), ox + 4, oy, ALL)).toEqual({ shape: '4x3', x: ox + 4, y: oy - 2, w: 3, h: 4 })
    }
  })
})

describe('mapDepositInfo', () => {
  it('4801:20888 — o\'yindagidek «Кварцевый массив» 2×2', () => {
    // atrofi butunlay silikat bo'lsa ham bu joyda 4×3 yoki 3×2 blok yo'q
    const block = rockBlockAt(solid(25), 4801, 20888)!
    expect(block).toEqual({
      shape: '2x2', x: 4800, y: 20887, w: 2, h: 2, kindKey: 'quartzMass', ores: ['Alumite', 'Quartz'],
    })
    expect(ru.map.formation.quartzMass).toBe('Кварцевый массив')
    // blokning to'rttala hujayrasi ham o'sha blok
    for (const [x, y] of [[4800, 20887], [4801, 20887], [4800, 20888]]) {
      expect(rockBlockAt(solid(25), x, y)).toEqual(block)
    }
  })

  it('blokning bir hujayrasi qazilsa, qolgani maydaroq bloklarga bo\'linadi', () => {
    const cells = dug(25, [4800, 20887])
    expect(rockBlockAt(cells, 4801, 20888)).toMatchObject({ shape: '2x1', kindKey: 'alumiteVein', ores: ['Alumite'] })
    const alone = dug(25, [4800, 20887], [4801, 20887])
    expect(rockBlockAt(alone, 4801, 20888)).toMatchObject({ shape: '1x1', kindKey: 'alumiteBlock', ores: ['Alumite'] })
    // qo'shni chunk yuklanmagan — blok to'liqligi noma'lum
    expect(rockBlockAt((x) => (x < 4801 ? null : 25), 4801, 20888)).toMatchObject({ shape: '2x1', x: 4801 })
  })

  it('muz va uglerodda faqat 3×2 va 4×3 bloklar bor', () => {
    expect(rockBlockAt(solid(27), 4801, 20888)).toMatchObject({ shape: '1x1', kindKey: 'iceBlock', ores: ['Water'] })
    expect(rockBlockAt(solid(28), 0, 116)).toMatchObject({ shape: '4x3', kindKey: 'diamondKimberlite' })
  })

  it('rudalar o\'yin qoidalaridagi lootByShape bilan bir xil', () => {
    const list = (key: string) => rockDepositInfoByKey(key)!.formations.map((f) => `${f.shape}:${f.oreCode}`)
    expect(list('silicateRock')).toEqual(['2x1:Alumite', '2x2:Quartz', '3x2:Beryl', '4x3:Zircon'])
    expect(list('sulfideRock')).toEqual(['2x1:Chalcopyrite', '2x2:Molybdenite', '3x2:Cobaltite', '4x3:Bismuth'])
    expect(list('phosphateRock')).toEqual(['2x1:Apatite', '2x2:Triphylite', '3x2:Xenotime', '4x3:Monazite'])
    expect(list('waterIce')).toEqual(['3x2:Salt', '4x3:Borate'])
    for (const code of [17, 18, 19, 20, 26]) expect(rockDepositInfo(code)?.mainOre).toBe('WasteRock')
    for (const code of [11, 15, 16, 30, 31, 45]) {
      expect(rockDepositInfo(code)).toBeNull()
      expect(rockBlockAt(solid(code), 4801, 20888)).toBeNull()
    }
    expect(rockBlockAt(solid(20), 4801, 20888)).toBeNull()
  })

  it('bazaviy drop o\'yindagi oynadagi bilan bir xil va blok rudalariga mos', () => {
    // «Кварцевый массив» oynasida: алюмит 0.05 кг вер. 20%, кварц 0.08 кг вер. 25%
    expect(blockDrops(25, '2x2')).toEqual([
      { code: 'Alumite', kg: 0.05, pct: 20 }, { code: 'Quartz', kg: 0.08, pct: 25 },
    ])
    for (const g of CELL_GROUPS) {
      const info = rockDepositInfoByKey(g.key)
      if (!info) {
        expect(blockDrops(g.codes[0], '1x1')).toEqual([])
        continue
      }
      expect(blockDrops(g.codes[0], '1x1').map((d) => d.code)).toEqual([info.mainOre])
      for (const f of info.formations) {
        expect(blockDrops(g.codes[0], f.shape).map((d) => d.code)).toEqual([...new Set([info.mainOre, f.oreCode])])
      }
    }
  })

  it('jadvaldagi kod va kalitlar legendadagi bilan mos, har blokning nomi bor', () => {
    const names = new Set<string>()
    for (const g of CELL_GROUPS) {
      const info = rockDepositInfoByKey(g.key)
      if (!info) continue
      expect(rockDepositInfo(g.codes[0])).toBe(info)
      for (const k of [info.singleKey, ...info.formations.map((f) => f.kindKey)]) if (k) names.add(k)
    }
    expect([...names].sort()).toEqual(Object.keys(ru.map.formation).sort())
  })
})

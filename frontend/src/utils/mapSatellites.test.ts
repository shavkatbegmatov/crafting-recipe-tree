import { describe, it, expect } from 'vitest'
import {
  SATELLITES, mapAreas, miningSites, satelliteAt, satelliteAtCell, satelliteName, withUnexplored,
} from './mapSatellites'

describe('SATELLITES', () => {
  it("to'rtburchaklar bir-birini kesmaydi, id'lar takrorlanmaydi", () => {
    expect(new Set(SATELLITES.map((s) => s.id)).size).toBe(SATELLITES.length)
    for (const a of SATELLITES) {
      for (const b of SATELLITES) {
        if (a === b) continue
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
        expect(overlap, `${a.id} × ${b.id}`).toBe(false)
      }
    }
  })
})

describe('satelliteAt', () => {
  it("botlar o'yindagi global xarita bilan bir xil yo'ldoshda (2026-12-06 joylari)", () => {
    expect(satelliteAtCell(8593, 28120)?.nameRu).toBe('Тиона') // Bot 0
    expect(satelliteAtCell(8790, 12096)?.nameRu).toBe('Гималия') // Bot 1
    expect(satelliteAtCell(6619, 15566)?.nameRu).toBe('Каллирроя') // Bot 2
    expect(satelliteAtCell(2712, 3099)?.nameRu).toBe('Карпо') // Bot 3 — uy bazasi
  })

  it("chegaralar: x + w va y + h — keyingi yo'ldosh; hech biriga tushmasa null", () => {
    expect(satelliteAt(82, 81)?.id).toBe('corda')
    expect(satelliteAt(83, 0)?.id).toBe('valetudo')
    expect(satelliteAt(0, 467)?.id).toBe('elara')
    expect(satelliteAt(0, 468)?.id).toBe('callirrhoe')
    expect(satelliteAt(400, 400)).toBeNull()
  })
})

describe('satelliteName', () => {
  it("kirillcha tillarda ruscha, qolganlarida inglizcha nom", () => {
    const himalia = SATELLITES.find((s) => s.id === 'elara')!
    expect(satelliteName(himalia, 'ru')).toBe('Гималия')
    expect(satelliteName(himalia, 'uz-cyr')).toBe('Гималия')
    expect(satelliteName(himalia, 'en')).toBe('Himalia')
    expect(satelliteName(himalia, 'uz')).toBe('Himalia')
  })
})

describe('mapAreas', () => {
  it("chunk'lar yo'ldosh bo'yicha guruhlanadi (qo'shni bo'lsa ham alohida); tushmaganlari — klaster", () => {
    const chunks = [
      // Gimaliya va Kalliroya chegarada tutashgan — klasterlashda bitta hudud bo'lib qolardi
      [100, 466], [101, 467], [102, 467],
      [100, 468], [100, 469],
      [84, 96],
      [400, 400], [401, 401],
    ]
    const areas = mapAreas(chunks)
    expect(areas.map((a) => [a.satellite?.id ?? null, a.count])).toEqual([
      ['elara', 3], ['callirrhoe', 2], [null, 2], ['karpo', 1],
    ])
    expect(areas[0]).toMatchObject({ x0: 100, y0: 466, x1: 102, y1: 467 })
    expect(areas[2]).toMatchObject({ x0: 400, y0: 400, x1: 401, y1: 401 })
  })
})

describe('miningSites', () => {
  it("avval ko'p uchraydigan joylari, keyin kamyoblari — o'yindagi tartibda", () => {
    expect(miningSites('Platinum').map((m) => `${m.satellite.nameRu}:${m.rare ? 'rare' : 'common'}`)).toEqual([
      'Диа:common', 'Валетудо:rare', 'Карпо:rare', 'Эупорие:rare',
    ])
  })

  it("kod belgilarsiz solishtiriladi; mineral bo'lmasa yoki kod yo'q bo'lsa — bo'sh", () => {
    expect(miningSites('Meteoric Iron').map((m) => m.satellite.id)).toEqual(['valetudo', 'euporie', 'elara', 'karpo'])
    expect(miningSites('Plastic')).toEqual([])
    expect(miningSites(null)).toEqual([])
  })

  it("yo'ldoshda bir mineral ham ko'p, ham kam uchraydigan bo'lib takrorlanmaydi", () => {
    for (const s of SATELLITES) {
      const all = [...s.minerals, ...s.rare]
      expect(new Set(all).size, s.id).toBe(all.length)
    }
  })
})

describe('withUnexplored', () => {
  it("o'rganilganlardan keyin chunk'i yo'q yo'ldoshlar (o'quv zonasisiz), to'rtburchagi bilan", () => {
    const list = withUnexplored(mapAreas([[84, 96], [400, 400]]))
    expect(list.slice(0, 2).map((a) => a.satellite?.id ?? null)).toEqual(['karpo', null])
    expect(list).toHaveLength(2 + 9)
    expect(list.some((a) => a.satellite?.id === 'nz2')).toBe(false)
    expect(list.find((a) => a.satellite?.id === 'callirrhoe')).toMatchObject({ x0: 0, y0: 468, x1: 309, y1: 777, count: 0 })
  })
})

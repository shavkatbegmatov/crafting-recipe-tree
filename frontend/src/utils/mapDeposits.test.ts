import { describe, it, expect } from 'vitest'
import { CHUNK, codesMask, SPACE } from './mapCells'
import { COMPASS_ARROW, compassDirection, findDeposits } from './mapDeposits'

type OvChunk = [number, number, number, number, number]

const ov = (cx: number, cy: number, dominant: number, explored = 0, rocks = codesMask([dominant])): OvChunk => [
  cx,
  cy,
  dominant,
  explored,
  rocks,
]

describe('compassDirection', () => {
  it('Y-pastga xarita tizimida barcha 8 yo\'nalishni to\'g\'ri aniqlaydi', () => {
    expect(compassDirection(100, 100, 100, 0)).toBe('N')
    expect(compassDirection(100, 100, 200, 0)).toBe('NE')
    expect(compassDirection(100, 100, 200, 100)).toBe('E')
    expect(compassDirection(100, 100, 200, 200)).toBe('SE')
    expect(compassDirection(100, 100, 100, 200)).toBe('S')
    expect(compassDirection(100, 100, 0, 200)).toBe('SW')
    expect(compassDirection(100, 100, 0, 100)).toBe('W')
    expect(compassDirection(100, 100, 0, 0)).toBe('NW')
    expect(COMPASS_ARROW.N).toBe('↑')
    expect(COMPASS_ARROW.SE).toBe('↘')
  })
})

describe('findDeposits', () => {
  const DENSE_ORE = 24
  const SULFIDE = 21
  const CRYO_ICE = 29
  const REGOLITH = 17

  it('qo\'shni chunklarni klasterlaydi, yaqin chunkni tanlaydi va detal chegarasini qisqartiradi', () => {
    // 2x1 klaster (5,5) va (6,5) hamda uzoqdagi yakka kon (20,5)
    const chunks: OvChunk[] = [
      ov(5, 5, DENSE_ORE, 10),
      ov(6, 5, DENSE_ORE, 20),
      ov(20, 5, DENSE_ORE, 0),
      ov(10, 10, SPACE, 0),
    ]
    const res = findDeposits(chunks, {
      rockCodes: [DENSE_ORE],
      origin: [2 * CHUNK, 5 * CHUNK + 16],
      sort: 'nearest',
    })

    expect(res.dominantMode).toBe(true)
    expect(res.deposits).toHaveLength(2)
    expect(res.deposits[0].chunks).toBe(2)
    expect(res.deposits[0].avgExplored).toBe(15)
    expect(res.deposits[0].target).toEqual([5 * CHUNK + 16, 5 * CHUNK + 16])
    expect(res.deposits[0].direction).toBe('E')
    expect(res.deposits[0].satellite?.id).toBe('corda')
    expect(res.deposits[0].bounds).toEqual({ x0: 3, y0: 3, x1: 7, y1: 7 })
  })

  it('dominant-first: oddiy maskada uchrasa ham avval dominant o\'zaklarni tanlaydi', () => {
    // Regolith dominant, lekin maskasida DenseOre ham bor — DenseOre dominantlari borligi uchun ular alohida olinadi
    const chunks: OvChunk[] = [
      ov(10, 10, REGOLITH, 0, codesMask([REGOLITH, DENSE_ORE])),
      ov(11, 10, REGOLITH, 0, codesMask([REGOLITH, DENSE_ORE])),
      ov(12, 10, DENSE_ORE, 0, codesMask([DENSE_ORE])),
    ]
    const res = findDeposits(chunks, { rockCodes: [DENSE_ORE] })

    expect(res.dominantMode).toBe(true)
    expect(res.deposits).toHaveLength(1)
    expect(res.deposits[0].chunks).toBe(1)
    expect(res.deposits[0].target[0]).toBe(12 * CHUNK + 16)
  })

  it('kamyob jins uchun dominant yo\'q bo\'lsa rocks maskasiga tushadi', () => {
    const chunks: OvChunk[] = [
      ov(2, 2, SULFIDE, 5, codesMask([SULFIDE, CRYO_ICE])),
      ov(2, 3, SULFIDE, 15, codesMask([SULFIDE, CRYO_ICE])),
    ]
    const res = findDeposits(chunks, { rockCodes: [CRYO_ICE] })

    expect(res.dominantMode).toBe(false)
    expect(res.deposits).toHaveLength(1)
    expect(res.deposits[0].chunks).toBe(2)
    expect(res.deposits[0].richChunks).toBe(0)
  })

  it('unminedOnly, minChunks, satelliteId va richest tartibini qo\'llaydi', () => {
    const chunks: OvChunk[] = [
      // Korda (0..82, 0..81): qazib bo'lingan (explored 90)
      ov(4, 4, DENSE_ORE, 90),
      // Korda: kichik (1 chunk)
      ov(10, 10, DENSE_ORE, 0),
      // Korda: yirik (3 chunk)
      ov(30, 30, DENSE_ORE, 10),
      ov(31, 30, DENSE_ORE, 10),
      ov(31, 31, DENSE_ORE, 10),
      // Dia (156.., 0..132): boshqa yo'ldoshda
      ov(160, 10, DENSE_ORE, 0),
    ]

    const corda = findDeposits(chunks, {
      rockCodes: [DENSE_ORE],
      satelliteId: 'corda',
      unminedOnly: true,
      minChunks: 2,
      origin: [0, 0],
      sort: 'richest',
    })
    expect(corda.totalCandidates).toBe(5)
    expect(corda.deposits).toHaveLength(1)
    expect(corda.deposits[0].chunks).toBe(3)

    const allWithExplored = findDeposits(chunks, {
      rockCodes: [DENSE_ORE],
      unminedOnly: false,
      origin: [4 * CHUNK + 16, 4 * CHUNK + 16],
      sort: 'nearest',
    })
    expect(allWithExplored.deposits).toHaveLength(4)
    expect(allWithExplored.deposits[0].avgExplored).toBe(90)
  })
})

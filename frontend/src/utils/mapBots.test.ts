import { describe, it, expect } from 'vitest'
import type { BotTrackPoint, MapBot } from '../api/map'
import {
  BOT_COLORS, DEFAULT_BOT_PERIOD, applyLive, botColor, botFocus, botHeading, botLabel, botPosition,
  buildAnimPath, formatCoord, isBotLive, mergeLiveTrack, parseBotPeriod, polylineAt, trackAlpha,
  trackSegments, withLive,
} from './mapBots'

const bot = (over: Partial<MapBot> = {}): MapBot => ({
  id: '3f09f548-7377-4210-8211-8f1b1ac15c80',
  name: 'Bot 2',
  lastSeenAt: null,
  lastX: null,
  lastY: null,
  points: [],
  ...over,
})

describe('mapBots', () => {
  it('davr: faqat ruxsat etilgan qiymatlar, aks holda 24 soat', () => {
    expect(parseBotPeriod('6')).toBe(6)
    expect(parseBotPeriod('168')).toBe(168)
    expect(parseBotPeriod('5')).toBe(DEFAULT_BOT_PERIOD)
    expect(parseBotPeriod(null)).toBe(DEFAULT_BOT_PERIOD)
    expect(parseBotPeriod('abc')).toBe(DEFAULT_BOT_PERIOD)
  })

  it('rang o\'ringa bog\'liq va aylanadi', () => {
    expect(botColor(0)).toBe(BOT_COLORS[0])
    expect(botColor(BOT_COLORS.length)).toBe(BOT_COLORS[0])
    expect(botColor(-1)).toBe(BOT_COLORS[BOT_COLORS.length - 1])
  })

  it('nom: bo\'lmasa — id boshi', () => {
    expect(botLabel(bot())).toBe('Bot 2')
    expect(botLabel(bot({ name: null }))).toBe('Bot 3f09f548')
    expect(botLabel(bot({ name: '  ' }))).toBe('Bot 3f09f548')
  })

  it('joyi: server bergan oxirgi joy, bo\'lmasa yo\'lning oxiri', () => {
    expect(botPosition(bot({ lastX: 5, lastY: 7, points: [[1, 1, 1, 1]] }))).toEqual([5, 7])
    expect(botPosition(bot({ points: [[1, 1, 1, 1], [2, 3, 4, 0]] }))).toEqual([3, 4])
    expect(botPosition(bot())).toBeNull()
  })

  it('botga o\'tish: atrofidagi chunk\'lar', () => {
    expect(botFocus([100, 65])).toEqual({ x0: 1, y0: 0, x1: 5, y1: 4 })
    expect(botFocus([0, 0], 1)).toEqual({ x0: -1, y0: -1, x1: 1, y1: 1 })
  })

  it('bo\'laklar: seg = 1 va birinchi nuqta yangi bo\'lak boshlaydi', () => {
    const pts: BotTrackPoint[] = [[1, 0, 0, 0], [2, 1, 0, 0], [3, 9, 9, 1], [4, 9, 8, 0], [5, 50, 50, 1]]
    const segs = trackSegments(pts)
    expect(segs.map((s) => s.length)).toEqual([2, 2, 1])
    expect(segs[1][0]).toBe(pts[2])
    expect(trackSegments([])).toEqual([])
  })

  it('shaffoflik: davr boshida xira, hozir to\'liq', () => {
    expect(trackAlpha(0, 0, 100)).toBeCloseTo(0.3)
    expect(trackAlpha(100, 0, 100)).toBe(1)
    expect(trackAlpha(50, 0, 100)).toBeCloseTo(0.65)
    expect(trackAlpha(-10, 0, 100)).toBeCloseTo(0.3)
    expect(trackAlpha(5, 10, 10)).toBe(1)
  })
})

describe('jonli botlar', () => {
  const ID = 'b1'
  const msg = (t: number, x: number, y: number, name: string | null = null) => ({ id: ID, name, t, x, y })

  it('jonli: oxirgi bir daqiqada ko\'rilgan', () => {
    const now = Date.parse('2026-12-13T10:00:00Z')
    expect(isBotLive('2026-12-13T09:59:30Z', now)).toBe(true)
    expect(isBotLive('2026-12-13T09:58:00Z', now)).toBe(false)
    expect(isBotLive(null, now)).toBe(false)
  })

  it('xabarlar: eski e\'tiborsiz, joy o\'zgarmasa nuqta qo\'shilmaydi, nom saqlanadi', () => {
    let s = applyLive(new Map(), [msg(1000, 10, 10, 'Bot 3')])
    s = applyLive(s, [msg(3000, 20, 10)])
    s = applyLive(s, [msg(2000, 99, 99)])        // kechikib kelgan
    s = applyLive(s, [msg(5000, 20, 10)])        // turibdi
    const b = s.get(ID)!
    expect(b.name).toBe('Bot 3')
    expect([b.t, b.x, b.y]).toEqual([5000, 20, 10])
    expect(b.trail).toEqual([[1000, 10, 10, 1], [3000, 20, 10, 0]])
  })

  it('xabarlar: bot yetolmaydigan masofa — yangi bo\'lak', () => {
    let s = applyLive(new Map(), [msg(1000, 10, 10)])
    s = applyLive(s, [msg(3000, 5000, 10)])
    expect(s.get(ID)!.trail[1][3]).toBe(1)
  })

  it('xabarlar: bir nechta burilish nuqtasi bo\'lsa hammasi saqlanadi', () => {
    let s = applyLive(new Map(), [{ id: ID, name: 'Bot 2', t: 1000, x: 10, y: 10 }])
    s = applyLive(s, [{
      id: ID,
      name: null,
      t: 2000,
      x: 20,
      y: 15,
      points: [
        [1300, 15, 10, 0],
        [1700, 20, 10, 0],
        [2000, 20, 15, 0],
      ],
    }])
    expect(s.get(ID)!.trail).toEqual([
      [1000, 10, 10, 1],
      [1300, 15, 10, 0],
      [1700, 20, 10, 0],
      [2000, 20, 15, 0],
    ])
  })

  it('yo\'l davomi: bazadagidan keyingi jonli nuqtalar qo\'shiladi va seg=1 saqlanadi', () => {
    const db: BotTrackPoint[] = [[1000, 0, 0, 1], [2000, 10, 0, 0]]
    const live: BotTrackPoint[] = [[1500, 5, 0, 1], [3000, 20, 0, 0], [4000, 30, 0, 0]]
    expect(mergeLiveTrack(db, live)).toEqual([...db, [3000, 20, 0, 0], [4000, 30, 0, 0]])
    // birinchi jonli nuqta seg=1 bo'lsa saqlanadi
    expect(mergeLiveTrack(db, [[2500, 11, 0, 1]])[2][3]).toBe(1)
    // jonli nuqta yetib bo'lmaydigan joyda — sakrash
    expect(mergeLiveTrack(db, [[2500, 9000, 0, 0]])[2][3]).toBe(1)
    expect(mergeLiveTrack(db, [])).toBe(db)
    expect(mergeLiveTrack([], live)[0]).toEqual([1500, 5, 0, 1])
  })

  it('animatsiya marshruti: oraliq burilishlarni oladi va masofa bo\'yicha yuradi', () => {
    const pts: BotTrackPoint[] = [
      [1000, 0, 0, 1],
      [2000, 10, 0, 0],
      [3000, 10, 10, 0],
    ]
    const built = buildAnimPath([0, 0], [0, 0], pts, [10, 10])
    expect(built).toEqual({ path: [[0, 0], [10, 0], [10, 10]], cutTime: 1000 })

    const mid = polylineAt(built.path, 0.75)
    expect(mid.pos[0]).toBeCloseTo(10)
    expect(mid.pos[1]).toBeCloseTo(5)
    expect(mid.drawn).toEqual([[0, 0], [10, 0], [10, 5]])
    expect(mid.heading).toBeCloseTo(Math.PI / 2)
  })

  it('withLive: yangiroq jonli joy ustun, eskirog\'i joyni o\'zgartirmaydi', () => {
    const base = { id: ID, pos: [1, 1] as [number, number], lastSeenAt: new Date(2000).toISOString(), points: [] }
    const newer = withLive(base, { name: null, t: 5000, x: 7, y: 8, trail: [[5000, 7, 8, 1]] })
    expect(newer.pos).toEqual([7, 8])
    expect(newer.lastSeenAt).toBe(new Date(5000).toISOString())
    expect(newer.points).toHaveLength(1)
    const older = withLive(base, { name: null, t: 1000, x: 7, y: 8, trail: [] })
    expect(older).toBe(base)
    expect(withLive(base, undefined)).toBe(base)
  })

  it('yo\'nalish: oxirgi farqli nuqtadan, bo\'lak chegarasidan o\'tmaydi', () => {
    const pts: BotTrackPoint[] = [[1, 0, 0, 1], [2, 10, 0, 0], [3, 10, 0, 0]]
    expect(botHeading(pts, [10, 0])).toBeCloseTo(0)
    expect(botHeading([[1, 5, 5, 1], [2, 5, 0, 0]], [5, 0])).toBeCloseTo(-Math.PI / 2)
    expect(botHeading([[1, 0, 0, 1], [2, 3, 3, 1]], [3, 3])).toBeNull()
    expect(botHeading(pts, null)).toBeNull()
  })

  it('koordinata o\'yindagidek', () => {
    expect(formatCoord(6689, 25409)).toBe('6 689 : 25 409')
    expect(formatCoord(12.4, 0)).toBe('12 : 0')
  })
})

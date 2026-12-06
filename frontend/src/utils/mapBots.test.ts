import { describe, it, expect } from 'vitest'
import type { BotTrackPoint, MapBot } from '../api/map'
import {
  BOT_COLORS, DEFAULT_BOT_PERIOD, botColor, botFocus, botLabel, botPosition, parseBotPeriod, trackAlpha,
  trackSegments,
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

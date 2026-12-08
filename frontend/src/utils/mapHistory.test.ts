import { describe, expect, it } from 'vitest'
import type { BotTrackPoint, MapHistory, MapVersion } from '../api/map'
import {
  OverviewCursor, activityRanges, adjacentChange, binChanges, botAt, buildHistoryIndex, changesUntil, overviewAt,
  tileVersionAt,
} from './mapHistory'

const FROM = Date.UTC(2026, 11, 1)
const iso = (ms: number) => new Date(ms).toISOString()

// chunk (1,1) va (2,1) — tile (0,0); chunk (20,1) — tile (1,0)
const history: MapHistory = {
  since: iso(FROM + 500),
  from: iso(FROM),
  to: iso(FROM + 10_000),
  truncated: false,
  base: [
    [FROM - 5_000, 1, 1, 16, 20, 4],
    [FROM - 9_000, 20, 1, 23, 50, 0],
  ],
  changes: [
    [FROM + 1_000, 1, 1, 16, 40, 4],
    [FROM + 2_000, 2, 1, 26, 10, 8],
    [FROM + 2_000, 1, 1, 16, 45, 4],
    [FROM + 6_000, 1, 1, 23, 90, 12],
  ] as MapVersion[],
}
const index = buildHistoryIndex(history)
const byChunk = (chunks: number[][]) => Object.fromEntries(chunks.map((c) => [`${c[0]},${c[1]}`, c.slice(2)]))

describe('buildHistoryIndex', () => {
  it('davr chegaralari va tile versiyalari (o\'sib boradi, takrorsiz)', () => {
    expect(index.from).toBe(FROM)
    expect(index.to).toBe(FROM + 10_000)
    expect(index.since).toBe(FROM + 500)
    expect(index.tileTimes.get('0,0')).toEqual([FROM - 5_000, FROM + 1_000, FROM + 2_000, FROM + 6_000])
    expect(index.tileTimes.get('1,0')).toEqual([FROM - 9_000])
  })
})

describe('overviewAt / OverviewCursor', () => {
  it('boshlang\'ich holat ustiga shu paytgacha bo\'lgan o\'zgarishlar', () => {
    expect(byChunk(overviewAt(index, FROM))).toEqual({ '1,1': [16, 20, 4], '20,1': [23, 50, 0] })
    expect(byChunk(overviewAt(index, FROM + 2_000))).toEqual({
      '1,1': [16, 45, 4], '20,1': [23, 50, 0], '2,1': [26, 10, 8],
    })
    expect(byChunk(overviewAt(index, FROM + 10_000))['1,1']).toEqual([23, 90, 12])
  })

  it('kursor oldinga va orqaga yurganda ham to\'g\'ri', () => {
    const cursor = new OverviewCursor(index)
    for (const t of [FROM, FROM + 1_500, FROM + 7_000, FROM + 1_000, FROM + 2_000, FROM]) {
      expect(byChunk(cursor.at(t))).toEqual(byChunk(overviewAt(index, t)))
    }
  })
})

describe('tileVersionAt', () => {
  it('keyin o\'zgarmagan tile — hozirgi (null), aks holda shu paytgacha oxirgi versiya', () => {
    expect(tileVersionAt(index, 1, 0, FROM)).toBeNull()
    expect(tileVersionAt(index, 0, 0, FROM + 6_500)).toBeNull()
    expect(tileVersionAt(index, 0, 0, FROM + 1_500)).toBe(FROM + 1_000)
    // ikki o'zgarish orasida surish — bir xil versiya, ya'ni bitta so'rov
    expect(tileVersionAt(index, 0, 0, FROM + 2_500)).toBe(tileVersionAt(index, 0, 0, FROM + 5_900))
    expect(tileVersionAt(index, 5, 5, FROM)).toBeNull()
  })
})

describe('changesUntil / adjacentChange', () => {
  it('sanoq va qo\'shni o\'zgarishlar', () => {
    expect(changesUntil(index, FROM)).toBe(0)
    expect(changesUntil(index, FROM + 2_000)).toBe(3)
    expect(adjacentChange(index, FROM, 1)).toBe(FROM + 1_000)
    expect(adjacentChange(index, FROM + 2_000, 1)).toBe(FROM + 6_000)
    expect(adjacentChange(index, FROM + 2_000, -1)).toBe(FROM + 1_000)
    expect(adjacentChange(index, FROM + 6_000, 1)).toBeNull()
    expect(adjacentChange(index, FROM + 1_000, -1)).toBeNull()
  })
})

describe('botAt', () => {
  const pts: BotTrackPoint[] = [
    [1_000, 0, 0, 1],
    [3_000, 20, 10, 0],
    [5_000, 100, 100, 1],   // yangi bo'lak — oraliqda sakrash taxmin qilinmaydi
  ]

  it('ikki nuqta orasida — chiziqli taxmin, yo\'l shu joygacha', () => {
    const s = botAt(pts, 2_000)
    expect(s.pos).toEqual([10, 5])
    expect(s.points).toEqual([[1_000, 0, 0, 1], [2_000, 10, 5, 0]])
    expect(s.seenAt).toBe(2_000)
  })

  it('bo\'laklar orasida — oxirgi nuqtada turadi', () => {
    const s = botAt(pts, 4_000)
    expect(s.pos).toEqual([20, 10])
    expect(s.points).toHaveLength(2)
    expect(s.seenAt).toBe(3_000)
  })

  it('davrda nuqtasi yo\'q — oxirgi ko\'ringan joyida (agar o\'sha paytdan oldin ko\'ringan bo\'lsa)', () => {
    expect(botAt(pts, 500).pos).toBeNull()
    expect(botAt([], 9_000, { at: 8_000, pos: [7, 7] }).pos).toEqual([7, 7])
    expect(botAt([], 7_000, { at: 8_000, pos: [7, 7] }).pos).toBeNull()
  })
})

describe('binChanges / activityRanges', () => {
  it('o\'zgarishlar piksel ustunlariga', () => {
    expect(binChanges(history.changes, FROM, FROM + 10_000, 100, 10)).toEqual([
      { x: 10, count: 1 }, { x: 20, count: 2 }, { x: 60, count: 1 },
    ])
    expect(binChanges(history.changes, FROM, FROM, 100)).toEqual([])
  })

  it('bot harakati oraliqlari: uzilish yoki yangi bo\'lak — yangi oraliq', () => {
    const pts: BotTrackPoint[] = [[0, 0, 0, 1], [100, 0, 0, 0], [200, 0, 0, 0], [900, 0, 0, 0], [950, 0, 0, 1]]
    expect(activityRanges(pts, 0, 1_000, 100, 150)).toEqual([[0, 20], [90, 91], [95, 96]])
  })
})

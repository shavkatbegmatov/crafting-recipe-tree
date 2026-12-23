import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_MARKS, hasMark, loadMarks, saveMarks, toggleMark } from './mapMarks'

beforeEach(() => localStorage.clear())

describe('mapMarks', () => {
  const block = { x: 4800, y: 20887, w: 2, h: 2 }

  it('belgi blok markaziga qo\'yiladi va shu blokning o\'zidan olib tashlanadi', () => {
    const marks = toggleMark([], block)
    expect(marks).toEqual([{ x: 4801, y: 20888 }])
    expect(hasMark(marks, block)).toBe(true)
    expect(hasMark(marks, { x: 4802, y: 20887, w: 2, h: 2 })).toBe(false)
    expect(toggleMark(marks, block)).toEqual([])
    // blok qazilib maydalansa ham belgi bitta hujayrada topiladi
    expect(hasMark(marks, { x: 4801, y: 20888, w: 1, h: 1 })).toBe(true)
  })

  it('brauzerda saqlanadi, buzuq yozuv e\'tiborsiz, soni cheklangan', () => {
    saveMarks([{ x: 1.5, y: -2 }])
    expect(loadMarks()).toEqual([{ x: 1.5, y: -2 }])
    localStorage.setItem('map.marks', '[{"x":1,"y":2},{"x":"1"},null,5]')
    expect(loadMarks()).toEqual([{ x: 1, y: 2 }])
    localStorage.setItem('map.marks', 'not json')
    expect(loadMarks()).toEqual([])

    let marks = loadMarks()
    for (let i = 0; i <= MAX_MARKS; i++) marks = toggleMark(marks, { x: i, y: 0, w: 1, h: 1 })
    expect(marks).toHaveLength(MAX_MARKS)
    expect(marks[0].x).toBe(1.5)
  })
})

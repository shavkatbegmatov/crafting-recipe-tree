import { describe, it, expect, beforeEach } from 'vitest'
import {
  flightMinutes, legMinutes, loadFlightTimes, loadStopMinutes, pairKey, perHour, rankByHour, saveFlightTimes,
  saveStopMinutes, withFlight,
} from './flightTimes'

beforeEach(() => localStorage.clear())

describe('flightTimes', () => {
  it("vaqt ikki tomonga bir xil; to'xtash har reysga qo'shiladi", () => {
    const times = withFlight({}, 'mareks', 'dia', 4)
    expect(pairKey('mareks', 'dia')).toBe(pairKey('dia', 'mareks'))
    expect(flightMinutes(times, 'dia', 'mareks')).toBe(4)
    expect(flightMinutes(times, 'dia', 'himalia')).toBeNull()
    expect(legMinutes(times, 'mareks', 'dia', 3)).toBe(7)
    expect(legMinutes(times, 'mareks', 'himalia', 3)).toBeNull()
    expect(withFlight(times, 'dia', 'mareks', null)).toEqual({})
  })

  it("soatiga foyda: 30 daqiqada 100 000 — soatiga 200 000; vaqt noma'lum — null", () => {
    expect(perHour(100_000, 30)).toBe(200_000)
    expect(perHour(100_000, null)).toBeNull()
    expect(perHour(100_000, 0)).toBeNull()
  })

  it("tartib: soatiga foydasi kattasi, vaqti noma'lumlari oxirida — foydasi bo'yicha", () => {
    const items = [
      { id: 'far', profit: 390_000, min: 60 }, // 390 000 / soat
      { id: 'near', profit: 150_000, min: 15 }, // 600 000 / soat
      { id: 'big', profit: 500_000, min: null },
      { id: 'small', profit: 10_000, min: null },
    ]
    expect(rankByHour(items, (x) => x.profit, (x) => x.min).map((x) => x.id)).toEqual(['near', 'far', 'big', 'small'])
  })

  it("brauzerda saqlanadi; buzilgan yoki noto'g'ri qiymatlar e'tiborsiz", () => {
    saveFlightTimes(withFlight({}, 'a', 'b', 12.5))
    saveStopMinutes(2)
    expect(loadFlightTimes()).toEqual({ 'a|b': 12.5 })
    expect(loadStopMinutes()).toBe(2)
    localStorage.setItem('trade.flightMinutes', '{"a|b": -1, "a|c": "5", "b|c": 7}')
    expect(loadFlightTimes()).toEqual({ 'b|c': 7 })
    localStorage.setItem('trade.flightMinutes', 'not json')
    expect(loadFlightTimes()).toEqual({})
    localStorage.setItem('trade.stopMinutes', 'abc')
    expect(loadStopMinutes()).toBe(0)
  })
})

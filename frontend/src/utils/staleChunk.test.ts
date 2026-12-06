import { describe, it, expect, vi } from 'vitest'
import { createStaleChunkReloader, isStaleChunkError } from './staleChunk'

describe('isStaleChunkError', () => {
  it('brauzerlarning lazy import xatolari', () => {
    expect(isStaleChunkError(new TypeError(
      'Failed to fetch dynamically imported module: https://erz-online.uz/assets/LoginPage-DOouy2ix.js',
    ))).toBe(true)
    expect(isStaleChunkError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isStaleChunkError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isStaleChunkError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true)
  })

  it('boshqa xatolar — yo\'q', () => {
    expect(isStaleChunkError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isStaleChunkError(null)).toBe(false)
    expect(isStaleChunkError({ message: 'Failed to fetch dynamically imported module' })).toBe(false)
  })
})

describe('createStaleChunkReloader', () => {
  const setup = (start = 1_000_000) => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }
    let t = start
    const reload = vi.fn()
    const make = () => createStaleChunkReloader({ storage, now: () => t, reload })
    return { make, reload, advance: (ms: number) => { t += ms } }
  }

  it('birinchi xatoda qayta yuklaydi; shu sahifada takroriy chaqiruv — yana yuklamaydi', () => {
    const { make, reload } = setup()
    const tryReload = make()
    expect(tryReload()).toBe(true)
    expect(tryReload()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('qayta yuklangandan keyin 10 soniya ichida yana yiqilsa — xato ko\'rsatiladi (sikl yo\'q)', () => {
    const { make, reload, advance } = setup()
    make()()
    advance(3_000)
    // Yangi sahifa — yangi reloader, sessionStorage esa o'sha
    expect(make()()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    advance(10_000)
    expect(make()()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('sessionStorage ishlamasa ham bir marta qayta yuklaydi', () => {
    const reload = vi.fn()
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    const tryReload = createStaleChunkReloader({ storage: broken, now: () => 5, reload })
    expect(tryReload()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(1)
  })
})

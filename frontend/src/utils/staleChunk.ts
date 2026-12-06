/**
 * Deploy'dan keyin ochiq qolgan tab eski build'ning lazy sahifa faylini so'raydi
 * (masalan, `LoginPage-DOouy2ix.js`) — u serverda endi yo'q, import yiqiladi va sahifa xato
 * oynasiga tushadi. Bunday holatda sahifani bir marta qayta yuklaymiz: yangi index.html yangi
 * fayl nomlarini beradi.
 *
 * Qayta yuklash sikliga tushmaslik uchun oxirgi urinish vaqti sessionStorage'da saqlanadi:
 * yaqinda qayta yuklangan bo'lsa (fayl haqiqatan yo'q yoki tarmoq uzilgan), oddiy xato
 * oynasi ko'rsatiladi.
 */

const KEY = 'staleChunkReloadAt'
const WINDOW_MS = 10_000

const PATTERNS = [
  'Failed to fetch dynamically imported module', // Chrome, Edge
  'error loading dynamically imported module', // Firefox
  'Importing a module script failed', // Safari
  'Unable to preload CSS', // Vite: sahifa CSS'i yuklanmadi
]

export function isStaleChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  return PATTERNS.some((p) => msg.includes(p))
}

interface ReloaderDeps {
  storage: Pick<Storage, 'getItem' | 'setItem'>
  now: () => number
  reload: () => void
}

/**
 * `tryReload()`: true — qayta yuklash boshlandi (yoki allaqachon boshlangan); false — yaqinda
 * urinilgan, xatoni ko'rsatish kerak.
 */
export function createStaleChunkReloader({ storage, now, reload }: ReloaderDeps) {
  let reloading = false
  return function tryReload(): boolean {
    if (reloading) return true
    // Yozuv yo'q — hali urinilmagan
    let last = Number.NEGATIVE_INFINITY
    try {
      const raw = storage.getItem(KEY)
      if (raw) last = Number(raw) || last
    } catch {
      // sessionStorage yopiq (maxfiy rejim) — himoyasiz bo'lsa ham bir marta urinamiz
    }
    if (now() - last < WINDOW_MS) return false
    try {
      storage.setItem(KEY, String(now()))
    } catch {
      // yozib bo'lmadi — davom etamiz
    }
    reloading = true
    reload()
    return true
  }
}

export const tryReloadForStaleChunk = createStaleChunkReloader({
  storage: typeof sessionStorage !== 'undefined' ? sessionStorage : { getItem: () => null, setItem: () => {} },
  now: () => Date.now(),
  reload: () => window.location.reload(),
})

/**
 * Vite lazy import yiqilganda `vite:preloadError` chiqaradi. Xatoni bekor qilmaymiz — u
 * ErrorBoundary'ga yetib boradi va qayta yuklanayotganini ko'rsatadi (render tashqarisidagi
 * importlar uchun ham shu tinglovchi ishlaydi).
 */
export function installStaleChunkReload(): void {
  window.addEventListener('vite:preloadError', () => {
    tryReloadForStaleChunk()
  })
}

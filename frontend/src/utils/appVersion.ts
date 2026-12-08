/**
 * Deploy'dan keyin ochiq qolgan tab eski build'da ishlashda davom etadi — yangi funksiyalar
 * sahifa qayta yuklanmaguncha ko'rinmaydi. Buni bilish uchun tab yuklagan build'ni serverdagi
 * joriy index.html bilan solishtiramiz.
 *
 * Vite fayl nomlariga kontent xeshini qo'shadi (`/assets/index-Dfwa2o5K.js`): index.html dagi
 * skript va stil fayllari ro'yxati build'ning "barmoq izi" bo'ladi, alohida versiya fayli
 * kerak emas. Lazy sahifa o'zgarsa ham kirish faylining xeshi o'zgaradi (u yangi fayl nomini
 * import qiladi), faqat CSS o'zgarsa — stil fayli nomi o'zgaradi.
 */

const SELECTOR = 'script[type="module"][src], link[rel="stylesheet"][href]'

/** `/assets/...` yo'li; boshqa manbalar (Google Fonts, dev'dagi `/src/main.tsx`) — null */
function assetPath(url: string): string | null {
  try {
    const path = new URL(url, 'https://build.invalid').pathname
    return path.startsWith('/assets/') ? path : null
  } catch {
    return null
  }
}

/** Build izi: tartiblangan `/assets/` fayllari. Ular yo'q bo'lsa (dev rejim) — null. */
export function buildFingerprint(root: ParentNode): string | null {
  const files = Array.from(root.querySelectorAll(SELECTOR), (el) =>
    assetPath(el.getAttribute('src') ?? el.getAttribute('href') ?? ''),
  )
    .filter((p): p is string => p !== null)
    .sort()
  return files.length > 0 ? files.join(' ') : null
}

export function fingerprintOfHtml(html: string): string | null {
  return buildFingerprint(new DOMParser().parseFromString(html, 'text/html'))
}

/**
 * Shu tab ishga tushgandagi build. Modul yuklanganda olinadi: lazy sahifalar o'z CSS'ini
 * keyinroq <head>'ga qo'shadi va ular index.html da yo'q — keyin olinsa, iz farq qilib qolardi.
 */
export const CURRENT_BUILD: string | null =
  typeof document === 'undefined' ? null : buildFingerprint(document)

/**
 * Serverdagi joriy build izi. `no-cache` — brauzer ETag bilan qayta tekshiradi: o'zgarmagan
 * bo'lsa server 304 qaytaradi va fayl qayta yuklanmaydi. Xato javob (deploy paytida 502) — null.
 */
export async function fetchLatestFingerprint(): Promise<string | null> {
  const res = await fetch('/index.html', { cache: 'no-cache', headers: { Accept: 'text/html' } })
  if (!res.ok) return null
  return fingerprintOfHtml(await res.text())
}

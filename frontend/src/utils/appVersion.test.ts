import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildFingerprint, fetchLatestFingerprint, fingerprintOfHtml } from './appVersion'

const prodHtml = (js: string, css: string) => `<!DOCTYPE html>
<html lang="ru">
  <head>
    <link href="https://fonts.googleapis.com/css2?family=Inter&display=swap" rel="stylesheet">
    <script type="module" crossorigin src="/assets/${js}"></script>
    <link rel="stylesheet" crossorigin href="/assets/${css}">
  </head>
  <body><div id="root"></div></body>
</html>`

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('build izi', () => {
  it('faqat /assets/ dagi skript va stil fayllari, tartiblangan', () => {
    expect(fingerprintOfHtml(prodHtml('index-Dfwa2o5K.js', 'index-FePoOxyQ.css'))).toBe(
      '/assets/index-Dfwa2o5K.js /assets/index-FePoOxyQ.css',
    )
  })

  it("kirish fayli yoki stil o'zgarsa — iz ham o'zgaradi", () => {
    const base = fingerprintOfHtml(prodHtml('index-A.js', 'index-A.css'))
    expect(fingerprintOfHtml(prodHtml('index-B.js', 'index-A.css'))).not.toBe(base)
    expect(fingerprintOfHtml(prodHtml('index-A.js', 'index-B.css'))).not.toBe(base)
    expect(fingerprintOfHtml(prodHtml('index-A.js', 'index-A.css'))).toBe(base)
  })

  it("to'liq URL va nisbiy yo'l bir xil hisoblanadi", () => {
    const doc = new DOMParser().parseFromString(
      '<script type="module" src="https://erz-online.uz/assets/index-A.js"></script>',
      'text/html',
    )
    expect(buildFingerprint(doc)).toBe('/assets/index-A.js')
  })

  it('dev rejimda (/src/main.tsx) — null', () => {
    const html = '<script type="module" src="/@vite/client"></script><script type="module" src="/src/main.tsx"></script>'
    expect(fingerprintOfHtml(html)).toBeNull()
  })
})

describe('fetchLatestFingerprint', () => {
  it('index.html ni ETag bilan qayta tekshirib oladi', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(prodHtml('index-B.js', 'index-B.css')))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchLatestFingerprint()).resolves.toBe('/assets/index-B.css /assets/index-B.js')
    expect(fetchMock).toHaveBeenCalledWith('/index.html', expect.objectContaining({ cache: 'no-cache' }))
  })

  it('xato javob (deploy paytida 502) — null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad Gateway', { status: 502 })))
    await expect(fetchLatestFingerprint()).resolves.toBeNull()
  })
})

import { describe, it, expect } from 'vitest'
import uz from './locales/uz.json'
import uzCyr from './locales/uz-cyr.json'
import ru from './locales/ru.json'
import en from './locales/en.json'
import i18n, { i18nReady, switchLanguage, LANGUAGES } from './index'

type Tree = { [key: string]: string | Tree }

function keys(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    typeof v === 'string' ? [prefix + k] : keys(v, `${prefix}${k}.`),
  )
}

const locales: Record<string, Tree> = { uz, 'uz-cyr': uzCyr, ru, en }

describe('tarjima fayllari', () => {
  // Brauzer faqat tanlangan tilni yuklaydi, zaxira til yo'q — biror tilda kalit yetishmasa,
  // UI'da tarjima o'rniga kalit ko'rinib qoladi.
  it('barcha tillarda kalitlar bir xil', () => {
    const reference = keys(uz).sort()
    for (const [code, tree] of Object.entries(locales)) {
      const own = keys(tree).sort()
      expect({ code, missing: reference.filter((k) => !own.includes(k)) }).toEqual({ code, missing: [] })
      expect({ code, extra: own.filter((k) => !reference.includes(k)) }).toEqual({ code, extra: [] })
    }
  })

  it("har bir til ro'yxatda va fayli bor", () => {
    expect(LANGUAGES.map((l) => l.code).sort()).toEqual(Object.keys(locales).sort())
  })
})

describe('tilni dinamik yuklash', () => {
  it('tanlangan til yuklanadi, boshqalari yuklanmaydi', async () => {
    await i18nReady
    await switchLanguage('uz-cyr')
    expect(i18n.language).toBe('uz-cyr')
    expect(i18n.t('errorBoundary.reload')).toBe((uzCyr.errorBoundary as Tree).reload)
    // 'uz-cyr' uchun 'uz' qo'shimcha yuklanmaydi (load: 'currentOnly', zaxira til yo'q)
    expect(i18n.languages).toEqual(['uz-cyr'])
  })

  it("noma'lum til tanlansa joriy til o'zgarmaydi", async () => {
    await switchLanguage('ru')
    await switchLanguage('de')
    expect(i18n.language).toBe('ru')
    expect(i18n.t('errorBoundary.reload')).toBe((ru.errorBoundary as Tree).reload)
  })
})

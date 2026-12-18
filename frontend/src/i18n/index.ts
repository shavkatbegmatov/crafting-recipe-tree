import i18n, { type BackendModule, type ResourceKey } from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { tryReloadForStaleChunk } from '../utils/staleChunk'

export const LANGUAGES = [
  { code: 'uz', label: 'UZ', name: "O'zbekcha" },
  { code: 'uz-cyr', label: 'УЗ', name: 'Ўзбекча' },
  { code: 'ru', label: 'RU', name: 'Русский' },
  { code: 'en', label: 'EN', name: 'English' },
]

const DEFAULT_LANGUAGE = 'uz'

// Har til alohida chunk: brauzer faqat tanlangan tilni yuklaydi (to'rttasi birga ~110 KB gzip edi).
const loaders = import.meta.glob<{ default: ResourceKey }>('./locales/*.json')

const lazyLocales: BackendModule = {
  type: 'backend',
  init() {},
  read(language, _namespace, callback) {
    const load = loaders[`./locales/${language}.json`]
    if (!load) {
      callback(new Error(`Unknown language: ${language}`), false)
      return
    }
    load().then(
      (module) => callback(null, module.default),
      (error: unknown) => {
        // Deploy'dan keyin eski tab yangi build'da yo'q fayl nomini so'raydi — sahifani yangilaymiz
        tryReloadForStaleChunk()
        callback(error instanceof Error ? error : new Error(String(error)), false)
      },
    )
  },
}

/** Tarjimalar yuklanib bo'lgach resolve bo'ladi — ilova shundan keyin render qilinadi (kalitlar ko'rinmasin). */
export const i18nReady = i18n
  .use(lazyLocales)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    supportedLngs: LANGUAGES.map((l) => l.code),
    // Faqat tanlangan til yuklanadi: 'uz-cyr' uchun 'uz' qo'shimcha yuklanmaydi
    load: 'currentOnly',
    // Zaxira til faqat brauzer tili qo'llab-quvvatlanmaganda tanlash uchun. Tanlangan tilga
    // ikkinchi til yuklanmaydi: barcha tarjimalarda kalitlar bir xil (locales.test.ts tekshiradi).
    fallbackLng: (code: string | undefined) => (code ? [] : [DEFAULT_LANGUAGE]),
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'language',
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false,
    },
  })
  .then(
    () => undefined,
    () => undefined,
  )

/**
 * Tilni almashtiradi: avval tarjima fayli yuklanadi, yuklanmasa joriy til qoladi (aks holda
 * i18next tilni baribir almashtirib, UI'da tarjima kalitlari ko'rinib qolardi).
 */
export async function switchLanguage(code: string): Promise<void> {
  await i18n.loadLanguages(code)
  if (i18n.hasResourceBundle(code, 'translation')) await i18n.changeLanguage(code)
}

export default i18n

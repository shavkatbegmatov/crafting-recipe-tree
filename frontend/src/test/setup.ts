// Ilovada tarjimalar dinamik yuklanadi (src/i18n/index.ts). Testlarda `i18n.changeLanguage` fayl
// yuklashini test vaqtiga (5 s) qo'shmasligi uchun barcha tillar oldindan modul keshiga olinadi.
await Promise.all(Object.values(import.meta.glob('../i18n/locales/*.json')).map((load) => load()))

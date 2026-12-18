// framer-motion animatsiya funksiyalari alohida chunk'da: main.tsx dagi <LazyMotion> ularni ilova
// ochilgach yuklaydi. Komponentlarda `motion.div` emas, `m.div` ishlating — `motion` butun
// kutubxonani (~35 KB gzip) asosiy bundle'ga qaytaradi (dev rejimida LazyMotion strict xato beradi).
export { domAnimation as default } from 'framer-motion'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CURRENT_BUILD, fetchLatestFingerprint } from '../utils/appVersion'

/** Ochiq tabda serverdagi build qanchalik tez-tez tekshiriladi */
export const UPDATE_CHECK_MS = 5 * 60_000
/** Fokus, ko'rinish va tarmoq hodisalari ketma-ket kelsa ham serverga bundan tez bormaymiz */
export const UPDATE_MIN_GAP_MS = 60_000
/** "Keyinroq" bosilgach eslatma shuncha vaqtdan keyin qayta chiqadi */
export const UPDATE_REMIND_MS = 30 * 60_000

export interface AppUpdateOptions {
  /** Tab ishlayotgan build izi; null (dev rejim) — tekshiruv o'chiq */
  current?: string | null
  /** Serverdagi joriy build izi; noma'lum bo'lsa null */
  fetchLatest?: () => Promise<string | null>
}

/**
 * Serverda yangi build chiqqanini kuzatadi: har {@link UPDATE_CHECK_MS} da, tab qayta
 * ko'ringanda, oynaga fokus qaytganda va tarmoq tiklanganda. Yashirin tabda so'rov yubormaydi.
 */
export function useAppUpdate({
  current = CURRENT_BUILD,
  fetchLatest = fetchLatestFingerprint,
}: AppUpdateOptions = {}) {
  const [latest, setLatest] = useState<string | null>(null)
  const [snoozed, setSnoozed] = useState<string | null>(null)
  const lastCheck = useRef(Number.NEGATIVE_INFINITY)

  useEffect(() => {
    if (!current) return
    let alive = true
    const check = () => {
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      if (now - lastCheck.current < UPDATE_MIN_GAP_MS) return
      lastCheck.current = now
      fetchLatest().then(
        (fp) => {
          // null — server javobi tushunarsiz (deploy davomida): avvalgi xulosani o'zgartirmaymiz.
          // Server yana shu build'ni bersa (orqaga qaytarilgan deploy), xabar yo'qoladi.
          if (alive && fp) setLatest(fp === current ? null : fp)
        },
        () => {
          // Tarmoq xatosi — keyingi tekshiruvda yana urinamiz
        },
      )
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    const timer = window.setInterval(check, UPDATE_CHECK_MS)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
    }
  }, [current, fetchLatest])

  useEffect(() => {
    if (!snoozed) return
    const timer = window.setTimeout(() => setSnoozed(null), UPDATE_REMIND_MS)
    return () => window.clearTimeout(timer)
  }, [snoozed])

  /** Shu build haqida eslatmani vaqtincha yashirish; undan ham yangisi chiqsa — darhol ko'rinadi */
  const snooze = useCallback(() => setSnoozed(latest), [latest])

  return { available: latest !== null && latest !== snoozed, snooze }
}

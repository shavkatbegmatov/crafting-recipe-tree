import { useEffect, useRef, useState } from 'react'

/**
 * Qiymat ko'pi bilan `ms`da bir marta yangilanadi (oxirgisi albatta yetib keladi). Tez o'zgaradigan
 * qiymat (o'ynatish, surish) bilan og'ir ish — tarmoq so'rovi, statistika — har kadrda qilinmasin.
 * `null`/`undefined` darhol o'tadi.
 */
export function useThrottledValue<T>(value: T, ms: number): T {
  const [out, setOut] = useState(value)
  const last = useRef(0)
  useEffect(() => {
    const wait = value == null ? 0 : Math.max(0, last.current + ms - Date.now())
    const id = window.setTimeout(() => {
      last.current = Date.now()
      setOut(() => value)
    }, wait)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return value == null || out == null ? value : out
}

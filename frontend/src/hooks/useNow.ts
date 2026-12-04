import { useEffect, useState } from 'react'

/** Joriy vaqt (ms), har {@code intervalMs}da yangilanadi — "N soat qoldi" kabi matnlar uchun. */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const handle = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(handle)
  }, [intervalMs])
  return now
}

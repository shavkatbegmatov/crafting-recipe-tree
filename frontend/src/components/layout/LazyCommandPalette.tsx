import { lazy, Suspense, useEffect, useState } from 'react'
import { isCommandPaletteShortcut } from '../../utils/commandShortcut'

// Buyruqlar oynasi (qidiruv indeksi, xarita va bozor yordamchilari) alohida chunk'da — birinchi
// marta ochilganda yuklanadi. Yuklanguncha Ctrl+K shu yerda tinglanadi, keyin CommandPalette o'zi.
const CommandPalette = lazy(() => import('./CommandPalette'))

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function LazyCommandPalette({ open, onOpenChange }: Props) {
  const [requested, setRequested] = useState(open)
  if (open && !requested) setRequested(true)

  useEffect(() => {
    if (requested) return
    function handleGlobalKey(e: KeyboardEvent) {
      if (isCommandPaletteShortcut(e)) {
        e.preventDefault()
        onOpenChange(true)
      }
    }
    window.addEventListener('keydown', handleGlobalKey)
    return () => window.removeEventListener('keydown', handleGlobalKey)
  }, [requested, onOpenChange])

  if (!requested) return null
  return (
    <Suspense fallback={null}>
      <CommandPalette open={open} onOpenChange={onOpenChange} />
    </Suspense>
  )
}

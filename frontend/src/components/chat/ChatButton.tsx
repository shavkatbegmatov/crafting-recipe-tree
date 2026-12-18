import { lazy, Suspense, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { m, AnimatePresence } from 'framer-motion'

// Chat paneli (xabarlar, WebSocket) alohida chunk'da — ko'pchilik chatni ochmaydi. Birinchi marta
// ochilganda yoki tugmaga kursor/fokus kelganda yuklanadi.
const ChatPanel = lazy(() => import('./ChatPanel'))

interface ChatButtonProps {
  open: boolean
  onOpen: () => void
  onClose: () => void
}

export default function ChatButton({ open, onOpen, onClose }: ChatButtonProps) {
  const [requested, setRequested] = useState(open)
  if (open && !requested) setRequested(true)
  const prefetch = () => setRequested(true)

  return (
    <>
      {/* Chat o'ng drawer */}
      {requested && (
        <Suspense fallback={null}>
          <ChatPanel open={open} onClose={onClose} />
        </Suspense>
      )}

      {/* FAB — chat yopiq bo'lганда ko'rinadi */}
      <AnimatePresence>
        {!open && (
          <m.button
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0, opacity: 0 }}
            transition={{ type: 'spring', damping: 20, stiffness: 300 }}
            onClick={onOpen}
            onPointerEnter={prefetch}
            onPointerDown={prefetch}
            onFocus={prefetch}
            className="fixed bottom-4 right-4 sm:right-6 z-[41]
                       w-12 h-12 rounded-full
                       bg-dark-gold/20 border border-dark-gold/30
                       text-dark-gold shadow-lg shadow-black/30
                       hover:bg-dark-gold/30 hover:border-dark-gold/50 hover:scale-105
                       active:scale-95 transition-all duration-200
                       flex items-center justify-center"
            aria-label="Chat"
          >
            <MessageCircle className="w-5 h-5" />
          </m.button>
        )}
      </AnimatePresence>
    </>
  )
}

import type { ReactNode } from 'react'

/** Filtr tugmasi: tanlangan holati oltin rangda (aria-pressed bilan). */
export default function Chip({ active, onClick, title, children }: {
  active: boolean
  onClick: () => void
  title?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
        active
          ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
          : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
      }`}
    >
      {children}
    </button>
  )
}

import { ArrowDown, ArrowUp } from 'lucide-react'

/** Jadval sarlavhasi — bosilganda shu ustun bo'yicha tartiblanadi. */
export default function SortHeader({ label, hint, active, desc, onClick }: {
  label: string
  hint: string
  active: boolean
  desc: boolean
  onClick: () => void
}) {
  const Icon = desc ? ArrowDown : ArrowUp
  return (
    <th className="text-right font-normal px-2 py-2" title={hint} aria-sort={active ? (desc ? 'descending' : 'ascending') : 'none'}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-0.5 hover:text-skin-base ${active ? 'text-dark-gold' : ''}`}
      >
        {label}
        {active && <Icon size={11} aria-hidden="true" />}
      </button>
    </th>
  )
}

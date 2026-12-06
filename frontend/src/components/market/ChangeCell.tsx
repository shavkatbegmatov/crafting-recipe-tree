import { Minus, TrendingDown, TrendingUp } from 'lucide-react'

/** Narx o'zgarishi, %: o'q belgisi bilan; 0,05% dan kichigi — o'zgarishsiz. */
export default function ChangeCell({ value, locale }: { value: number | null; locale: string }) {
  if (value == null) return <span className="text-skin-dark">—</span>
  const rounded = Math.abs(value) < 0.05 ? 0 : value
  const Icon = rounded > 0 ? TrendingUp : rounded < 0 ? TrendingDown : Minus
  return (
    <span className="inline-flex items-center gap-1">
      <Icon size={12} aria-hidden="true" />
      {new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(rounded)}%
    </span>
  )
}

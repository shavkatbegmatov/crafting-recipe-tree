import { useTranslation } from 'react-i18next'
import { Hammer } from 'lucide-react'
import CraftableResultCard from './CraftableResultCard'
import type { CraftableItem } from '../../api/craftable'

interface Props {
  /** Bevosita yasab bo'lmaydigan, lekin oraliq itemlarni ham yasab yasaladigan itemlar */
  items: CraftableItem[]
  colorOf: (categoryCode?: string) => string
  /** Sahifadagi sarlavha darajasi */
  heading?: 'h2' | 'h3'
}

/** "Oraliq itemlar orqali yasash mumkin" bo'limi — CraftableSearchPage va InventoryPage'da. */
export default function ChainCraftableSection({ items, colorOf, heading: Heading = 'h3' }: Props) {
  const { t } = useTranslation()
  if (items.length === 0) return null
  return (
    <div className="space-y-2.5">
      <div>
        <Heading className="text-sm font-medium text-skin-base flex items-center gap-1.5">
          <Hammer size={15} className="text-dark-gold" />
          {t('craftable.chainTitle')} <span className="text-skin-muted">({items.length})</span>
        </Heading>
        <p className="text-[11px] text-skin-dark mt-0.5">{t('craftable.chainHint')}</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {items.map((c) => (
          <CraftableResultCard key={c.resultItemId} item={c} categoryColor={colorOf(c.categoryCode)} />
        ))}
      </div>
    </div>
  )
}

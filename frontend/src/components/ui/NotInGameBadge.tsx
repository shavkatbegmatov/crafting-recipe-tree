import { useTranslation } from 'react-i18next'
import { Hourglass } from 'lucide-react'

interface Props {
  size?: 'sm' | 'md'
  /** Faqat ikonka — tor joylar uchun (yon panel, kartalar); izoh sichqoncha ostida. */
  iconOnly?: boolean
}

/**
 * "Hali o'yinda yo'q" belgisi: item o'yin qoidalarida (retseptlarda) bor, lekin o'yinda
 * hali chiqmagan — ikonkasi yo'q, market va omborlarda uchramagan. Kategoriya ranglaridan
 * ajralib turishi uchun sovuq kulrang va uzuq chiziqli ramka.
 */
export default function NotInGameBadge({ size = 'sm', iconOnly = false }: Props) {
  const { t } = useTranslation()
  const label = t('notInGame.label')
  const hint = t('notInGame.hint')

  if (iconOnly) {
    return (
      <span
        role="img"
        aria-label={label}
        title={`${label} — ${hint}`}
        className="inline-flex shrink-0 text-slate-400"
      >
        <Hourglass size={12} aria-hidden="true" />
      </span>
    )
  }

  const sizeClass = size === 'sm' ? 'text-xs px-2 py-0.5 gap-1' : 'text-sm px-3 py-1 gap-1.5'
  return (
    <span
      title={hint}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded border border-dashed border-slate-400/50 bg-slate-400/10 font-medium text-slate-300 ${sizeClass}`}
    >
      <Hourglass size={size === 'sm' ? 11 : 13} aria-hidden="true" />
      {label}
    </span>
  )
}

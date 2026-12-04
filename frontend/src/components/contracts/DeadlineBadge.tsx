import { useTranslation } from 'react-i18next'
import { AlarmClock, Clock, Infinity as InfinityIcon } from 'lucide-react'
import { deadlineStatus, timeLeftParts } from '../../utils/contracts'

interface Props {
  deadline: string | null
  now: number
}

const STYLES = {
  none: 'text-skin-muted border-dark-border',
  ok: 'text-skin-muted border-dark-border',
  soon: 'bg-amber-500/10 text-amber-400 border-amber-500/40',
  expired: 'bg-red-500/10 text-red-400 border-red-400/40',
} as const

/** Muddat: "2 kun 3 soat qoldi" / 24 soatdan kam — sariq / o'tgan — qizil. */
export default function DeadlineBadge({ deadline, now }: Props) {
  const { t } = useTranslation()
  const status = deadlineStatus(deadline, now)
  const parts = deadline ? timeLeftParts(deadline, now) : null

  let label: string
  if (status === 'none') label = t('contracts.noDeadline')
  else if (status === 'expired' || !parts) label = t('contracts.overdue')
  else if (parts.days > 0) label = t('contracts.timeLeftDays', { days: parts.days, hours: parts.hours })
  else if (parts.hours > 0) label = t('contracts.timeLeftHours', { hours: parts.hours, minutes: parts.minutes })
  else label = t('contracts.timeLeftMinutes', { minutes: Math.max(1, parts.minutes) })

  const Icon = status === 'none' ? InfinityIcon : status === 'ok' ? Clock : AlarmClock

  return (
    <span
      className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${STYLES[status]}`}
      title={deadline ? new Date(deadline).toLocaleString() : undefined}
    >
      <Icon size={12} /> {label}
    </span>
  )
}

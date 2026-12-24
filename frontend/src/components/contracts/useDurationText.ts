import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

/** Davomiylik matni: "2 дн. 3 ч", "2 дн.", "5 ч 20 мин", "8 мин". */
export function useDurationText() {
  const { t } = useTranslation()
  return useCallback((ms: number) => {
    const total = Math.max(1, Math.floor(ms / 60_000))
    const days = Math.floor(total / 1440)
    const hours = Math.floor((total % 1440) / 60)
    const minutes = total % 60
    if (days > 0) return hours > 0 ? t('contracts.game.daysHours', { days, hours }) : t('contracts.game.days', { days })
    if (hours > 0) {
      return minutes > 0 ? t('contracts.timeShortHoursMin', { hours, minutes }) : t('contracts.timeShortHours', { hours })
    }
    return t('contracts.timeShortMinutes', { minutes })
  }, [t])
}

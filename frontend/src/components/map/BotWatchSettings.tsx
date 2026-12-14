import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import { useBotWatch, useDeleteBotWatch, useSaveBotWatch } from '../../hooks/useBotWatch'
import TelegramConnect from '../market/TelegramConnect'
import { formatPrice, parseAmount } from '../../utils/market'
import { toast } from '../../utils/toast'

const DEFAULT_IDLE = '5'
const MAX_IDLE_MINUTES = 180

/**
 * Xarita sahifasida (vaqt chizig'i ostida): botlar holati haqida bildirishnoma sozlamasi —
 * uzoq harakatsiz qolish (zZz), trum to'lishi (kg) va energiya 0 ga tushishi.
 */
export default function BotWatchSettings({ locale }: { locale: string }) {
  const { t } = useTranslation()
  const { data } = useBotWatch()
  const save = useSaveBotWatch()
  const remove = useDeleteBotWatch()

  const [idleText, setIdleText] = useState(DEFAULT_IDLE)
  const [cargoText, setCargoText] = useState('')
  const [lowEnergy, setLowEnergy] = useState(true)

  useEffect(() => {
    if (!data) return
    if (data.enabled) {
      setIdleText(data.idleMinutes != null ? String(data.idleMinutes) : '')
      setCargoText(data.cargoKg != null ? String(data.cargoKg) : '')
      setLowEnergy(data.lowEnergy)
    } else {
      setIdleText(DEFAULT_IDLE)
      setCargoText('')
      setLowEnergy(true)
    }
  }, [data])

  const idleTrim = idleText.trim()
  const idleVal = idleTrim === '' ? null : Number(idleTrim)
  const idleInvalid = idleTrim !== '' && (!Number.isInteger(idleVal) || (idleVal ?? 0) < 1 || (idleVal ?? 0) > MAX_IDLE_MINUTES)

  const cargoTrim = cargoText.trim()
  const cargoVal = cargoTrim === '' ? null : parseAmount(cargoTrim)
  const cargoInvalid = cargoTrim !== '' && (cargoVal == null || cargoVal <= 0)

  const hasAnyCondition = idleVal != null || cargoVal != null || lowEnergy
  const enabled = !!data?.enabled
  const unchanged = enabled
    && (data?.idleMinutes ?? null) === idleVal
    && (data?.cargoKg ?? null) === cargoVal
    && !!data?.lowEnergy === lowEnergy
  const busy = save.isPending || remove.isPending

  const submit = () => {
    if (idleInvalid || cargoInvalid || !hasAnyCondition) return
    save.mutate(
      { enabled: true, idleMinutes: idleVal, cargoKg: cargoVal, lowEnergy },
      { onSuccess: () => toast.success(t('botAlerts.savedToast')) },
    )
  }

  const disable = () =>
    remove.mutate(undefined, { onSuccess: () => toast.success(t('botAlerts.disabledToast')) })

  const activeParts: string[] = []
  if (data?.enabled) {
    if (data.idleMinutes != null) activeParts.push(t('botAlerts.summaryIdle', { min: data.idleMinutes }))
    if (data.cargoKg != null) activeParts.push(t('botAlerts.summaryCargo', { kg: formatPrice(data.cargoKg, locale) }))
    if (data.lowEnergy) activeParts.push(t('botAlerts.summaryEnergy'))
  }

  return (
    <section className="panel p-4 space-y-2" aria-labelledby="bot-alerts-title" data-testid="bot-alerts">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="bot-alerts-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <BellRing size={16} className="text-dark-gold" />
          {t('botAlerts.title')}
        </h2>
        <span className={`text-[11px] tabular-nums ${enabled ? 'text-green-400' : 'text-skin-dark'}`} data-testid="bot-alerts-status">
          {enabled ? t('botAlerts.on', { summary: activeParts.join(' · ') }) : t('botAlerts.off')}
        </span>
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label className="flex items-center gap-1.5 text-[11px] text-skin-muted">
            {t('botAlerts.idleLabel')}
            <input
              inputMode="numeric"
              value={idleText}
              onChange={(e) => setIdleText(e.target.value)}
              placeholder={DEFAULT_IDLE}
              aria-invalid={idleInvalid}
              className={`w-14 bg-dark-bg border rounded px-2 py-1 text-xs text-skin-base text-right tabular-nums
                placeholder:text-skin-dark focus:outline-none ${idleInvalid ? 'border-red-500/60' : 'border-dark-border focus:border-dark-gold/50'}`}
            />
            <span className="text-skin-dark">{t('botAlerts.idleUnit')}</span>
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-skin-muted">
            {t('botAlerts.cargoLabel')}
            <input
              inputMode="decimal"
              value={cargoText}
              onChange={(e) => setCargoText(e.target.value)}
              placeholder="5000"
              aria-invalid={cargoInvalid}
              className={`w-20 bg-dark-bg border rounded px-2 py-1 text-xs text-skin-base text-right tabular-nums
                placeholder:text-skin-dark focus:outline-none ${cargoInvalid ? 'border-red-500/60' : 'border-dark-border focus:border-dark-gold/50'}`}
            />
            <span className="text-skin-dark">{t('botAlerts.cargoUnit')}</span>
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-skin-muted cursor-pointer">
            <input
              type="checkbox"
              checked={lowEnergy}
              onChange={(e) => setLowEnergy(e.target.checked)}
              className="accent-dark-gold"
            />
            {t('botAlerts.lowEnergy')}
          </label>
          <button
            type="submit"
            disabled={busy || idleInvalid || cargoInvalid || !hasAnyCondition || unchanged}
            className="text-[11px] px-2.5 py-1 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30
              hover:bg-dark-gold/25 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {enabled ? t('botAlerts.save') : t('botAlerts.enable')}
          </button>
          {enabled && (
            <button
              type="button"
              onClick={disable}
              disabled={busy}
              className="text-[11px] text-skin-muted hover:text-red-400 disabled:opacity-50"
            >
              {t('botAlerts.disable')}
            </button>
          )}
        </form>
        {enabled && <TelegramConnect compact type="BOT_ALERT" />}
      </div>
      <p className="text-[11px] text-skin-dark">
        {!hasAnyCondition ? <span className="text-amber-400">{t('botAlerts.needOne')}</span> : t('botAlerts.hint')}
      </p>
    </section>
  )
}

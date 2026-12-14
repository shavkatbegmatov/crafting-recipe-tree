import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'
import { useDeleteRouteAlert, useRouteAlert, useSaveRouteAlert } from '../../hooks/useRouteAlert'
import TelegramConnect from '../market/TelegramConnect'
import { formatPrice, parseAmount } from '../../utils/market'
import { STALE_HOURS } from '../../utils/trade'
import { toast } from '../../utils/toast'

/** Yoqilmagan bo'lsa maydonda taklif qilinadigan chegara, ₣ */
const DEFAULT_MIN = '5000'

/**
 * Savdo sahifasidagi yo'llar ustida: foydali yo'llar haqida bildirishnoma — minimal foyda, yoqish
 * va o'chirish. Recorder narx yuborganda yangi narxli hablar orasida shundan foydali yangi yo'l
 * chiqsa, saytda va (ulangan bo'lsa) Telegram'da xabar keladi.
 */
export default function RouteAlertSettings({ locale }: { locale: string }) {
  const { t } = useTranslation()
  const { data } = useRouteAlert()
  const save = useSaveRouteAlert()
  const remove = useDeleteRouteAlert()
  const [text, setText] = useState(DEFAULT_MIN)

  // Saqlangan chegara maydonga bir marta (va keyingi saqlashlardan keyin) qo'yiladi
  const current = data?.enabled ? data.minProfit : null
  useEffect(() => {
    if (current != null) setText(String(current))
  }, [current])

  const value = parseAmount(text)
  const invalid = text.trim() !== '' && value == null
  const busy = save.isPending || remove.isPending
  const enabled = !!data?.enabled

  const submit = () => {
    if (value == null) return
    save.mutate(value, { onSuccess: () => toast.success(t('routeAlerts.savedToast')) })
  }
  const disable = () => remove.mutate(undefined, { onSuccess: () => toast.success(t('routeAlerts.disabledToast')) })

  return (
    <section className="panel p-4 space-y-2" aria-labelledby="route-alerts-title" data-testid="route-alerts">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="route-alerts-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <BellRing size={16} className="text-dark-gold" />
          {t('routeAlerts.title')}
        </h2>
        <span className={`text-[11px] tabular-nums ${enabled ? 'text-green-400' : 'text-skin-dark'}`} data-testid="route-alerts-status">
          {enabled && current != null ? t('routeAlerts.on', { min: formatPrice(current, locale) }) : t('routeAlerts.off')}
        </span>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label className="flex items-center gap-1.5 text-[11px] text-skin-muted">
            {t('routeAlerts.minProfit')}
            <input
              inputMode="decimal"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={DEFAULT_MIN}
              aria-invalid={invalid}
              className={`w-24 bg-dark-bg border rounded px-2 py-1 text-xs text-skin-base text-right tabular-nums
                placeholder:text-skin-dark focus:outline-none ${invalid ? 'border-red-500/60' : 'border-dark-border focus:border-dark-gold/50'}`}
            />
            <span className="text-skin-dark">₣</span>
          </label>
          <button
            type="submit"
            disabled={busy || value == null || (enabled && value === current)}
            className="text-[11px] px-2.5 py-1 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30
              hover:bg-dark-gold/25 transition-colors disabled:opacity-50 disabled:pointer-events-none"
          >
            {enabled ? t('routeAlerts.save') : t('routeAlerts.enable')}
          </button>
          {enabled && (
            <button
              type="button"
              onClick={disable}
              disabled={busy}
              className="text-[11px] text-skin-muted hover:text-red-400 disabled:opacity-50"
            >
              {t('routeAlerts.disable')}
            </button>
          )}
        </form>
        {enabled && <TelegramConnect compact type="ROUTE_ALERT" />}
      </div>
      <p className="text-[11px] text-skin-dark">{t('routeAlerts.hint', { hours: STALE_HOURS })}</p>
    </section>
  )
}

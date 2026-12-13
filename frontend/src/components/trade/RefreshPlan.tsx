import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Clock, MapPinned } from 'lucide-react'
import type { MarketItemPrice } from '../../api/market'
import { formatPrice, formatSigned, relativeTime } from '../../utils/market'
import type { RefreshTarget } from '../../utils/refreshPlan'
import { hubLabel, STALE_HOURS } from '../../utils/trade'

/** Panel ochiq yoki yig'ilganligi (sukut bo'yicha ochiq) */
const OPEN_KEY = 'trade.refreshOpen'

/**
 * "Куда слетать за ценами": narxi eski hablar — ularga tayangan yo'llar foydasi bo'yicha — va
 * omboringiz bor, lekin bozor narxi olinmagan bazalar. U yerda recorder yoqilgan holda bozor
 * ochilsa, narxlar yangilanadi. Ro'yxat bo'sh bo'lsa panel chiqmaydi.
 */
export default function RefreshPlan({ targets, hubName, nameOf, locale }: {
  targets: RefreshTarget[]
  hubName: (id: string) => string
  nameOf: (item: MarketItemPrice) => string
  locale: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) !== '0')

  if (targets.length === 0) return null

  const toggle = () => {
    const next = !open
    setOpen(next)
    localStorage.setItem(OPEN_KEY, next ? '1' : '0')
  }

  return (
    <section className="panel overflow-hidden" data-testid="refresh-plan">
      <h2 className="text-sm font-semibold text-skin-base">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="w-full p-4 flex items-center gap-2 text-left hover:text-dark-gold transition-colors"
        >
          <MapPinned size={16} className="text-dark-gold" aria-hidden="true" />
          {t('refresh.title')}
          <span className="text-[11px] font-normal text-skin-dark tabular-nums">{targets.length}</span>
          {open
            ? <ChevronDown size={14} className="ml-auto text-skin-dark" aria-hidden="true" />
            : <ChevronRight size={14} className="ml-auto text-skin-dark" aria-hidden="true" />}
        </button>
      </h2>
      {open && (
        <div className="px-4 pb-3 -mt-2 space-y-2">
          <p className="text-[11px] text-skin-muted">{t('refresh.subtitle')}</p>
          <ol className="text-xs">
            {targets.map((x, i) => {
              const name = hubLabel({ id: x.id, name: x.name })
              return (
                <li
                  key={x.id}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 border-t border-dark-border/30"
                  data-testid="refresh-target"
                >
                  <span className="text-skin-dark tabular-nums">{i + 1}.</span>
                  {x.noMarket ? (
                    <span className="text-skin-base font-medium">{name}</span>
                  ) : (
                    <Link to={`/market?base=${encodeURIComponent(x.id)}`} className="text-skin-base font-medium hover:text-dark-gold">
                      {name}
                    </Link>
                  )}
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-amber-400"
                    title={x.capturedAt ? new Date(x.capturedAt).toLocaleString(locale) : undefined}
                  >
                    <Clock size={10} aria-hidden="true" />
                    {x.capturedAt ? relativeTime(x.capturedAt, locale) : t('refresh.noPrices')}
                  </span>
                  {x.routes > 0 && (
                    <span className="text-skin-muted">
                      {t('refresh.routes', { n: x.routes })}
                      {' · '}
                      <span className="text-green-400 tabular-nums" title={t('refresh.atStakeHint')}>
                        {t('refresh.atStake', { value: formatSigned(x.atStake, locale) })}
                      </span>
                    </span>
                  )}
                  {x.best && (
                    <span className="text-[11px] text-skin-dark">
                      {t('refresh.best', {
                        item: nameOf(x.best.item),
                        from: hubName(x.best.from),
                        to: hubName(x.best.to),
                        profit: formatSigned(x.best.profit, locale),
                      })}
                    </span>
                  )}
                  {x.storageItems > 0 && (
                    <span className="text-[11px] text-skin-muted" title={t('refresh.storageHint')}>
                      {t('refresh.storage', { n: x.storageItems, value: formatPrice(x.storageValue, locale) })}
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
          <p className="text-[11px] text-skin-dark">{t('refresh.footnote', { hours: STALE_HOURS })}</p>
        </div>
      )}
    </section>
  )
}

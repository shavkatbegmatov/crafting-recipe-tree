import { useTranslation } from 'react-i18next'
import type { CargoHubSale } from '../../utils/cargoSale'
import { formatBotCargo } from '../../utils/mapBots'
import { formatPrice, relativeTime } from '../../utils/market'
import { isStale } from '../../utils/trade'

interface Props {
  /** Hablar, eng foydalisi birinchi */
  sales: readonly CargoHubSale[]
  /** Har mineral o'zi eng qimmat turadigan habda sotilsa, ₣ */
  split: number | null
  /** Yukning faqat bir qismi ma'lum — hamma qiymat "kamida" */
  partial: boolean
  now: number
  locale: string
}

/** Bot yukini qaysi habda sotish foydaliroq: tushum, narxlar yoshi va xaridorsiz qoladigan qismi. */
export default function BotCargoHubs({ sales, split, partial, now, locale }: Props) {
  const { t } = useTranslation()
  if (sales.length === 0) return null
  const sign = partial ? '≥ ' : ''
  return (
    <div className="pl-3 border-l border-dark-border space-y-1 text-[10px] text-skin-muted" data-testid="bot-cargo-hubs">
      <p className="text-skin-base font-medium">{t('map.cargoHubs.title')}</p>
      <ul className="space-y-1">
        {sales.map((s, i) => {
          const stale = isStale(s.capturedAt, now)
          return (
            <li key={s.hubId} className="leading-snug">
              {/* Tor ustunda (telefon) narx keyingi qatorga o'tadi — nom so'z o'rtasidan bo'linmaydi */}
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className={`grow basis-20 min-w-0 break-words ${i === 0 ? 'text-skin-base' : ''}`}>{s.hubName}</span>
                <span className={`shrink-0 ml-auto tabular-nums ${i === 0 ? 'text-green-300/90' : 'text-skin-base'}`}>
                  {sign}{formatPrice(s.revenue, locale)} ₣
                </span>
              </div>
              <div className="flex flex-wrap gap-x-1.5 text-skin-dark">
                {s.capturedAt && (
                  <span
                    className={stale ? 'text-amber-400/90' : ''}
                    title={t(stale ? 'map.cargoHubs.staleHint' : 'map.cargoHubs.ageHint')}
                  >
                    {relativeTime(s.capturedAt, locale, now)}
                  </span>
                )}
                {s.unsoldKg >= 1 && (
                  <span title={t('map.cargoHubs.unsoldHint')}>
                    {t('map.cargoHubs.unsold', { kg: formatBotCargo(s.unsoldKg, locale) })}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {split != null && split > sales[0].revenue * 1.01 && (
        <p title={t('map.cargoHubs.splitHint')}>
          {t('map.cargoHubs.split', { value: `${sign}${formatPrice(split, locale)}` })}
        </p>
      )}
    </div>
  )
}

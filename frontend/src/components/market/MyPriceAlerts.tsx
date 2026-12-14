import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { BellRing, Trash2 } from 'lucide-react'
import type { MarketItemPrice } from '../../api/market'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useMarketHubs } from '../../hooks/useMarket'
import { useDeletePriceAlert, usePriceAlerts } from '../../hooks/usePriceAlerts'
import ItemImageIcon from '../ui/ItemImageIcon'
import TelegramConnect from './TelegramConnect'
import { formatPrice, humanizeCode, intlLocale, relativeTime } from '../../utils/market'
import { alertKey, alertNow } from '../../utils/priceAlerts'
import { hubLabel } from '../../utils/trade'

/**
 * Bozor sahifasida: foydalanuvchining barcha narx shartlari — joriy narx, holat va o'chirish.
 * Shart yo'q bo'lsa panel chiqmaydi (shart item sahifasidagi market panelida qo'shiladi).
 */
export default function MyPriceAlerts() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { data: alerts = [] } = usePriceAlerts()
  const { hubs } = useMarketHubs(alerts.length > 0)
  const remove = useDeletePriceAlert()

  // Item ma'lumoti (nom, rasm) — kod kaliti bo'yicha istalgan habdan
  const items = useMemo(() => {
    const map = new Map<string, MarketItemPrice>()
    for (const hub of hubs) {
      for (const m of hub.items) {
        const key = alertKey(m.code)
        if (!map.has(key) || (m.itemId != null && map.get(key)!.itemId == null)) map.set(key, m)
      }
    }
    return map
  }, [hubs])

  if (alerts.length === 0) return null

  return (
    <section className="panel overflow-hidden" aria-labelledby="my-alerts-title">
      <div className="p-4 pb-2">
        <h2 id="my-alerts-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <BellRing size={16} className="text-dark-gold" />
          {t('priceAlerts.myTitle')}
        </h2>
        <p className="text-[11px] text-skin-muted mt-0.5">{t('priceAlerts.mySubtitle')}</p>
        <TelegramConnect className="mt-2" type="PRICE_ALERT" />
      </div>
      <div className="overflow-x-auto px-4 pb-3">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-skin-dark text-[11px]">
              <th className="text-left font-normal pb-1.5">{t('priceAlerts.colItem')}</th>
              <th className="text-left font-normal pb-1.5 pl-3">{t('priceAlerts.colCondition')}</th>
              <th className="text-left font-normal pb-1.5 pl-3">{t('priceAlerts.hub')}</th>
              <th className="text-right font-normal pb-1.5 pl-3" title={t('priceAlerts.colNowHint')}>
                {t('priceAlerts.colNow')}
              </th>
              <th className="text-left font-normal pb-1.5 pl-3">{t('priceAlerts.colStatus')}</th>
              <th className="pb-1.5"><span className="sr-only">{t('priceAlerts.delete')}</span></th>
            </tr>
          </thead>
          <tbody>
            {alerts.map((a) => {
              const item = items.get(alertKey(a.itemCode))
              const name = (item && getField(item, 'name')) || humanizeCode(a.itemCode)
              const now = alertNow(hubs, a)
              const linkHub = now.hubId ?? a.baseId
              const sideLabel = a.side === 'bid' ? t('priceAlerts.sideBidShort') : t('priceAlerts.sideAskShort')
              return (
                <tr key={a.id} className="border-t border-dark-border/30">
                  <td className="py-1.5">
                    <span className="flex items-center gap-2 min-w-0">
                      <ItemImageIcon imageUrl={item?.imageUrl ?? null} alt={name} size={20} />
                      {item?.itemId != null ? (
                        <Link to={`/items/${item.itemId}`} className="text-skin-base hover:text-dark-gold truncate">{name}</Link>
                      ) : (
                        <span className="text-skin-base truncate">{name}</span>
                      )}
                    </span>
                  </td>
                  <td className="py-1.5 pl-3 whitespace-nowrap text-skin-base">
                    {sideLabel} {a.direction === 'above' ? '≥' : '≤'}{' '}
                    <span className="tabular-nums">{formatPrice(a.threshold, locale)}</span>
                    <span className="text-[10px] text-skin-dark"> ₣</span>
                  </td>
                  <td className="py-1.5 pl-3 text-skin-muted whitespace-nowrap">
                    {a.baseId
                      ? hubLabel(hubs.find((h) => h.id === a.baseId) ?? { id: a.baseId, name: null })
                      : t('priceAlerts.anyHub')}
                  </td>
                  <td className={`py-1.5 pl-3 text-right tabular-nums whitespace-nowrap ${now.met ? 'text-green-400' : 'text-skin-muted'}`}>
                    {linkHub && now.price != null ? (
                      <Link
                        to={`/market?base=${encodeURIComponent(linkHub)}&item=${encodeURIComponent(item?.code ?? a.itemCode)}`}
                        className="hover:text-dark-gold"
                      >
                        {formatPrice(now.price, locale)}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-1.5 pl-3 whitespace-nowrap">
                    {a.triggered ? (
                      <span
                        className="text-[10px] px-1.5 rounded bg-green-500/15 text-green-400"
                        title={t('priceAlerts.triggeredHint', {
                          price: formatPrice(a.lastPrice, locale),
                          time: a.lastTriggeredAt ? relativeTime(a.lastTriggeredAt, locale) : '—',
                        })}
                      >
                        {t('priceAlerts.triggered')}
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 rounded bg-dark-border/40 text-skin-muted" title={t('priceAlerts.waitingHint')}>
                        {t('priceAlerts.waiting')}
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 pl-2 text-right">
                    <button
                      type="button"
                      onClick={() => remove.mutate(a.id)}
                      disabled={remove.isPending && remove.variables === a.id}
                      className="text-skin-dark hover:text-red-400 disabled:opacity-50"
                      aria-label={t('priceAlerts.delete')}
                      title={t('priceAlerts.delete')}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

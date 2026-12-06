import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Clock, Pickaxe } from 'lucide-react'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useItems } from '../../hooks/useItems'
import { useMarketHubs } from '../../hooks/useMarket'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import SortHeader from '../ui/SortHeader'
import Spinner from '../ui/Spinner'
import SatelliteBadges from './SatelliteBadges'
import { satelliteName } from '../../utils/mapSatellites'
import { formatKg, formatPrice, humanizeCode, intlLocale } from '../../utils/market'
import { mineralValues, type MineralQuote, type MineralValue } from '../../utils/miningValue'
import { hubLabel, isStale, sortByKey } from '../../utils/trade'

/** Qazilgan miqdor variantlari, kg. */
const AMOUNTS = [100, 1000, 10000] as const
type SortKey = 'revenue' | 'bid'

/**
 * "Nimani qazish foydali": yo'ldoshlardagi har mineral — qayerda uchraydi va bozorda qancha turadi
 * (eng qimmat xaridor, tanlangan miqdorni darhol sotish tushumi, qazimasdan sotib olish narxi).
 */
export default function MineralValueTable() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const items = useItems()
  const market = useMarketHubs(true)
  const [amount, setAmount] = useState<number>(1000)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'revenue', desc: true })

  const hubById = useMemo(() => new Map(market.hubs.map((h) => [h.id, h])), [market.hubs])
  const rows = useMemo(() => {
    const values = mineralValues(items.data ?? [], market.hubs, amount)
    return sortByKey(values, (v) => (sort.key === 'revenue' ? v.sale?.sale.revenue ?? null : v.bestBid?.price ?? null), sort.desc)
  }, [items.data, market.hubs, amount, sort])

  const kg = t('market.kg')
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: true }))
  const nameOf = (v: MineralValue) => (v.item ? getField(v.item, 'name') || v.item.name : humanizeCode(v.code))
  const hubLine = (q: { hubId: string; capturedAt: string | null }, extra?: string) => (
    <span className="flex items-center justify-end gap-1 text-[10px] text-skin-dark">
      <span className="truncate max-w-[10rem]">{hubLabel(hubById.get(q.hubId))}</span>
      {extra && <span className="whitespace-nowrap">· {extra}</span>}
      {isStale(q.capturedAt) && (
        <span title={t('overview.staleHint')} className="inline-flex shrink-0">
          <Clock size={10} className="text-amber-400" />
        </span>
      )}
    </span>
  )
  const price = (q: MineralQuote | null, extra?: (q: MineralQuote) => string | undefined) =>
    q ? (
      <>
        <span className="block tabular-nums text-skin-base">{formatPrice(q.price, locale)} ₣</span>
        {hubLine(q, extra?.(q))}
      </>
    ) : (
      <span className="text-skin-dark">—</span>
    )

  return (
    <section className="panel overflow-hidden" aria-labelledby="mineral-value-title">
      <div className="p-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="mineral-value-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <Pickaxe size={16} className="text-dark-gold" />
          {t('miningValue.title')}
        </h2>
        <div className="flex items-center gap-1.5 sm:ml-auto" role="group" aria-label={t('miningValue.amount')}>
          <span className="text-[11px] text-skin-muted">{t('miningValue.amount')}</span>
          {AMOUNTS.map((a) => (
            <Chip key={a} active={amount === a} onClick={() => setAmount(a)}>
              {formatKg(a, locale)} {kg}
            </Chip>
          ))}
        </div>
        <p className="w-full text-[11px] text-skin-muted">{t('miningValue.subtitle')}</p>
      </div>

      {market.loading || items.isLoading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-dark-card">
              <tr className="text-skin-muted border-b border-dark-border">
                <th className="text-left font-normal px-3 py-2">{t('miningValue.colMineral')}</th>
                <th className="text-left font-normal px-2 py-2">{t('miningValue.colWhere')}</th>
                <SortHeader
                  label={t('miningValue.colBid')}
                  hint={t('miningValue.bidHint')}
                  active={sort.key === 'bid'}
                  desc={sort.desc}
                  onClick={() => toggleSort('bid')}
                />
                <SortHeader
                  label={t('miningValue.colRevenue', { amount: formatKg(amount, locale) })}
                  hint={t('miningValue.revenueHint')}
                  active={sort.key === 'revenue'}
                  desc={sort.desc}
                  onClick={() => toggleSort('revenue')}
                />
                <th className="text-right font-normal px-3 py-2" title={t('miningValue.askHint')}>
                  {t('miningValue.colAsk')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const name = nameOf(v)
                const s = v.sale
                return (
                  <tr key={v.code} className="border-b border-dark-border/40 hover:bg-dark-hover align-top">
                    <td className="px-3 py-1.5">
                      <span className="flex items-center gap-2">
                        <ItemImageIcon imageUrl={v.item?.imageUrl} alt={name} size={20} />
                        {v.item ? (
                          <Link to={`/items/${v.item.id}`} className="truncate text-skin-base hover:text-skin-accent transition-colors">
                            {name}
                          </Link>
                        ) : (
                          <span className="truncate text-skin-base">{name}</span>
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="flex flex-wrap gap-x-2.5 gap-y-0.5">
                        {v.sites.map(({ satellite, rare }) => (
                          <span
                            key={`${satellite.id}-${rare}`}
                            className="inline-flex items-center gap-1 whitespace-nowrap"
                            title={t(rare ? 'mining.rare' : 'mining.common')}
                          >
                            <span className={rare ? 'text-amber-300/90' : 'text-skin-base'}>
                              {satelliteName(satellite, i18n.language)}
                            </span>
                            {rare && <span className="text-[10px] text-skin-dark">{t('mining.rare')}</span>}
                            <SatelliteBadges satellite={satellite} />
                          </span>
                        ))}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {price(v.bestBid, (q) => (q.amount != null ? t('miningValue.upTo', { amount: formatKg(q.amount, locale) }) : undefined))}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {s ? (
                        <>
                          <span className="block tabular-nums text-green-300">{formatPrice(s.sale.revenue, locale)} ₣</span>
                          {hubLine(s)}
                          {s.sale.qty < amount - 1e-6 && (
                            <span className="block text-[10px] text-amber-400">
                              {t('miningValue.partial', { qty: formatKg(s.sale.qty, locale) })}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-skin-dark">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right">{price(v.bestAsk)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="px-4 py-2 text-[11px] text-skin-dark">{t('miningValue.footnote')}</p>
    </section>
  )
}

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Clock, Pickaxe } from 'lucide-react'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useItems } from '../../hooks/useItems'
import { useMarketHubs } from '../../hooks/useMarket'
import { useRecipeBook } from '../../hooks/useRecipeBook'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import SortHeader from '../ui/SortHeader'
import Spinner from '../ui/Spinner'
import SatelliteBadges from './SatelliteBadges'
import { satelliteName } from '../../utils/mapSatellites'
import { formatKg, formatPrice, formatSignedPct, humanizeCode, intlLocale } from '../../utils/market'
import { BLOCK_ORES } from '../../utils/oreBlocks'
import { mineralValues, type MineralQuote, type MineralValue } from '../../utils/miningValue'
import { processingByMaterial, type ProcessingOption } from '../../utils/processing'
import { hubLabel, isStale, sortByKey } from '../../utils/trade'

/** Qazilgan miqdor variantlari, kg. */
const AMOUNTS = [100, 1000, 10000] as const
type SortKey = 'revenue' | 'bid' | 'process'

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
  const recipes = useRecipeBook()
  const [amount, setAmount] = useState<number>(1000)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'revenue', desc: true })

  const hubById = useMemo(() => new Map(market.hubs.map((h) => [h.id, h])), [market.hubs])
  const values = useMemo(() => mineralValues(items.data ?? [], market.hubs, amount), [items.data, market.hubs, amount])
  // Har mineraldan yasaladigan eng foydali item (mineral saytda bo'lsa)
  const processing = useMemo(() => {
    const ids = values.flatMap((v) => (v.item ? [v.item.id] : []))
    const all = processingByMaterial(items.data ?? [], recipes.data ?? [], market.hubs, ids)
    return new Map([...all].map(([id, opts]) => [id, opts[0] ?? null]))
  }, [values, items.data, recipes.data, market.hubs])
  const bestProcess = (v: MineralValue): ProcessingOption | null => (v.item ? processing.get(v.item.id) ?? null : null)
  const itemById = useMemo(() => new Map((items.data ?? []).map((it) => [it.id, it])), [items.data])

  const rows = useMemo(() => {
    const key = (v: MineralValue) =>
      sort.key === 'revenue' ? v.sale?.sale.revenue ?? null
        : sort.key === 'bid' ? v.bestBid?.price ?? null
          : (v.item ? processing.get(v.item.id)?.value ?? null : null)
    return sortByKey(values, key, sort.desc)
  }, [values, processing, sort])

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

  const processCell = (o: ProcessingOption | null, rawBid: number | null) => {
    if (!o) return <span className="text-skin-dark">—</span>
    // Eng yaxshi yo'l ham zarar — katta manfiy son o'rniga qisqa belgi (tafsiloti item sahifasida)
    if (o.value <= 0) {
      return (
        <span className="text-[11px] text-skin-dark cursor-help" title={t('processing.notWorthHint')}>
          {t('processing.notWorth')}
        </span>
      )
    }
    const product = itemById.get(o.productId)
    const productName = product ? getField(product, 'name') || product.name : `#${o.productId}`
    const better = rawBid == null || o.value > rawBid
    const diff = rawBid != null && rawBid > 0 ? ((o.value - rawBid) / rawBid) * 100 : null
    return (
      <>
        <span className={`block tabular-nums ${better ? 'text-green-300' : 'text-skin-base'}`}>
          {formatPrice(o.value, locale)} ₣/{kg}
        </span>
        <span className="flex items-center justify-end gap-1 text-[10px] text-skin-dark">
          <Link to={`/items/${o.productId}`} className="truncate max-w-[10rem] hover:text-skin-accent">
            {productName}
          </Link>
          {diff != null && (
            <span className={`whitespace-nowrap ${diff > 0 ? 'text-green-400/80' : ''}`} title={t('processing.diffHint')}>
              · {formatSignedPct(diff, locale)}%
            </span>
          )}
        </span>
      </>
    )
  }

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

      {market.loading || items.isLoading || recipes.isLoading ? (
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
                <SortHeader
                  label={t('processing.colProcess')}
                  hint={t('processing.processHint')}
                  active={sort.key === 'process'}
                  desc={sort.desc}
                  onClick={() => toggleSort('process')}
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
                        {/* Yo'ldosh ro'yxatida yo'q ruda — qaysi jins blokidan chiqishi */}
                        {v.sites.length === 0 && BLOCK_ORES.filter((o) => o.oreCode === v.code).map((o) => (
                          <span key={o.kindKey} className="text-skin-muted" title={t(`map.formation.${o.kindKey}`)}>
                            {t(`map.cell.${o.rockKey}`)} {o.shape.replace('x', '×')}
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
                    <td className="px-2 py-1.5 text-right">{processCell(bestProcess(v), v.bestBid?.price ?? null)}</td>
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

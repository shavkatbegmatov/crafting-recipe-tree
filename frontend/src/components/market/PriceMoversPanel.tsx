import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, Clock, TrendingDown, TrendingUp } from 'lucide-react'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useMarketHubs } from '../../hooks/useMarket'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import Spinner from '../ui/Spinner'
import { formatKg, formatPrice, humanizeCode, intlLocale } from '../../utils/market'
import { moveSignal, priceMoves, type MoveSide, type PriceMove } from '../../utils/priceMovers'
import { hubLabel, isStale } from '../../utils/trade'

/** Boshida ko'rsatiladigan qatorlar soni; qolgani "hammasi" tugmasi bilan. */
const TOP = 15

type Direction = 'all' | 'up' | 'down'
type SideFilter = 'all' | MoveSide

/**
 * Bozor sahifasida: barcha hablar bo'yicha sutkalik eng katta narx o'zgarishlari. Qator bosilsa,
 * sahifa shu hab va itemga o'tadi (grafik va order kitobi).
 */
export default function PriceMoversPanel() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const { hubs, loading } = useMarketHubs(true)
  const [direction, setDirection] = useState<Direction>('all')
  const [side, setSide] = useState<SideFilter>('all')
  const [showAll, setShowAll] = useState(false)

  const all = useMemo(() => priceMoves(hubs), [hubs])
  const moves = useMemo(
    () =>
      all.filter(
        (m) => (direction === 'all' || (direction === 'up' ? m.pct > 0 : m.pct < 0)) && (side === 'all' || m.side === side),
      ),
    [all, direction, side],
  )
  const hubById = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs])
  const shown = showAll ? moves : moves.slice(0, TOP)

  return (
    <section className="panel overflow-hidden" aria-labelledby="price-movers-title">
      <div className="p-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="price-movers-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <TrendingUp size={16} className="text-dark-gold" />
          {t('movers.title')}
        </h2>
        <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
          <span role="group" aria-label={t('movers.direction')} className="flex gap-1.5">
            <Chip active={direction === 'all'} onClick={() => setDirection('all')}>{t('movers.all')}</Chip>
            <Chip active={direction === 'up'} onClick={() => setDirection('up')}>{t('movers.up')}</Chip>
            <Chip active={direction === 'down'} onClick={() => setDirection('down')}>{t('movers.down')}</Chip>
          </span>
          <span className="w-px h-4 bg-dark-border mx-1" aria-hidden="true" />
          <span role="group" aria-label={t('movers.side')} className="flex gap-1.5">
            <Chip active={side === 'all'} onClick={() => setSide('all')}>{t('movers.bothSides')}</Chip>
            <Chip active={side === 'bid'} onClick={() => setSide('bid')} title={t('movers.bidHint')}>{t('market.bid')}</Chip>
            <Chip active={side === 'ask'} onClick={() => setSide('ask')} title={t('movers.askHint')}>{t('market.ask')}</Chip>
          </span>
        </div>
        <p className="w-full text-[11px] text-skin-muted">{t('movers.subtitle')}</p>
      </div>

      {loading && all.length === 0 ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : moves.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-skin-dark">{t('movers.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-dark-card">
              <tr className="text-skin-muted border-b border-dark-border">
                <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
                <th className="text-left font-normal px-2 py-2">{t('movers.colHub')}</th>
                <th className="text-left font-normal px-2 py-2">{t('movers.colSide')}</th>
                <th className="text-right font-normal px-2 py-2">{t('movers.colPrice')}</th>
                <th className="text-right font-normal px-2 py-2" title={t('market.changeHint')}>{t('market.change')}</th>
                <th className="text-left font-normal px-3 py-2">{t('movers.colSignal')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <Row
                  key={`${m.hubId}-${m.item.code}-${m.side}`}
                  m={m}
                  name={(m.item.itemId && getField(m.item, 'name')) || humanizeCode(m.item.code)}
                  hub={hubLabel(hubById.get(m.hubId))}
                  locale={locale}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="px-4 py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {moves.length > TOP && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[11px] text-skin-muted hover:text-dark-gold">
            {showAll ? t('movers.showLess') : t('movers.showAll', { count: moves.length })}
          </button>
        )}
        <p className="text-[11px] text-skin-dark">{t('movers.footnote')}</p>
      </div>
    </section>
  )
}

/** O'zgarish foizi; 10 martadan ko'p o'sgan bo'lsa — "×N" (bema'ni katta foiz o'rniga). */
function formatMove(m: PriceMove, locale: string): string {
  const ratio = m.cur / m.prev
  if (ratio >= 10) return `×${formatKg(ratio, locale)}`
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(m.pct)}%`
}

function Row({ m, name, hub, locale }: { m: PriceMove; name: string; hub: string; locale: string }) {
  const { t } = useTranslation()
  const up = m.pct > 0
  const signal = moveSignal(m)
  const unit = m.item.pieces ? t('market.unitPcs') : t('market.unit')
  const link = `/market?base=${encodeURIComponent(m.hubId)}&item=${encodeURIComponent(m.item.code)}`
  return (
    <tr className="border-b border-dark-border/40 hover:bg-dark-hover">
      <td className="px-3 py-1.5">
        <Link
          to={link}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex items-center gap-2 text-skin-base hover:text-skin-accent"
        >
          <ItemImageIcon imageUrl={m.item.imageUrl} alt={name} size={20} />
          <span className="truncate">{name}</span>
        </Link>
      </td>
      <td className="px-2 py-1.5 text-skin-muted">
        <span className="inline-flex items-center gap-1">
          <span className="truncate max-w-[12rem]">{hub}</span>
          {isStale(m.capturedAt) && (
            <span title={t('overview.staleHint')} className="inline-flex shrink-0">
              <Clock size={10} className="text-amber-400" />
            </span>
          )}
        </span>
      </td>
      <td className="px-2 py-1.5 text-skin-muted whitespace-nowrap">
        {m.side === 'bid' ? t('market.bid') : t('market.ask')}
      </td>
      <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
        <span className="text-skin-dark">{formatPrice(m.prev, locale)}</span>
        <ArrowRight size={10} className="inline mx-1 text-skin-dark" aria-hidden="true" />
        <span className="text-skin-base">{formatPrice(m.cur, locale)}</span>
        <span className="text-[10px] text-skin-dark"> {unit}</span>
      </td>
      <td className={`px-2 py-1.5 text-right tabular-nums whitespace-nowrap ${up ? 'text-green-400' : 'text-red-400'}`}>
        <span className="inline-flex items-center gap-1">
          {up ? <TrendingUp size={12} aria-hidden="true" /> : <TrendingDown size={12} aria-hidden="true" />}
          {formatMove(m, locale)}
        </span>
      </td>
      <td className="px-3 py-1.5 whitespace-nowrap">
        {signal && (
          <span
            className="text-[10px] px-1.5 py-px rounded border border-green-500/30 bg-green-500/10 text-green-300"
            title={t(signal === 'sell' ? 'movers.signalSellHint' : 'movers.signalBuyHint')}
          >
            {t(signal === 'sell' ? 'movers.signalSell' : 'movers.signalBuy')}
          </span>
        )}
      </td>
    </tr>
  )
}

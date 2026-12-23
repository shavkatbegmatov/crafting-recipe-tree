import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Crosshair } from 'lucide-react'
import { formatCoord } from '../../utils/mapBots'
import { COMPASS_ARROW } from '../../utils/mapDeposits'
import { satelliteName } from '../../utils/mapSatellites'
import type { OreBlock } from '../../utils/oreBlocks'
import { relativeTime } from '../../utils/market'

const INITIAL_VISIBLE = 8
const MAX_VISIBLE = 30

interface Props {
  blocks: readonly OreBlock[]
  /** Butun xaritada (yoki tanlangan hududda) topilgani — ro'yxatdagisidan ko'p bo'lishi mumkin. */
  total: number
  loading: boolean
  failed: boolean
  selectedId: string | null
  /** Hudud tanlangan — har qatorda yo'ldosh nomi shart emas. */
  hideSatellite: boolean
  /** Hududda topilmasa — butun xaritadan qidirish; allaqachon butun xarita bo'lsa berilmaydi. */
  onWiden?: () => void
  lang: string
  locale: string
  onSelect: (block: OreBlock) => void
  onCopy: (pos: readonly [number, number]) => void
}

/** Tanlangan rudaning butun bloklari: botga eng yaqinidan, joyi, yo'nalishi va qachon ko'rilgani bilan. */
export default function OreBlockList({
  blocks, total, loading, failed, selectedId, hideSatellite, onWiden, lang, locale, onSelect, onCopy,
}: Props) {
  const { t } = useTranslation()
  const [showAll, setShowAll] = useState(false)

  if (loading || failed || blocks.length === 0) {
    const text = loading ? 'map.deposits.blocksLoading' : failed ? 'map.deposits.blocksError' : 'map.deposits.blocksEmpty'
    return (
      <div className="rounded-lg border border-dark-border/60 bg-dark-bg/40 px-3 py-3 text-xs text-skin-muted
        flex flex-wrap items-center justify-between gap-2">
        <span role="status">{t(text)}</span>
        {!loading && !failed && onWiden && (
          <button
            type="button"
            onClick={onWiden}
            className="text-[11px] px-2 py-0.5 rounded border border-dark-gold/30 text-dark-gold hover:bg-dark-gold/15 transition-colors"
          >
            {t('map.deposits.blocksWiden')}
          </button>
        )}
      </div>
    )
  }

  const shown = blocks.slice(0, showAll ? MAX_VISIBLE : INITIAL_VISIBLE)
  const more = Math.min(MAX_VISIBLE, blocks.length) - INITIAL_VISIBLE
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] text-skin-muted">
        {t('map.deposits.blocksTotal', { n: total.toLocaleString(locale) })}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {shown.map((b, i) => {
          const active = selectedId === b.id
          const coords = formatCoord(b.target[0], b.target[1])
          return (
            <div
              key={b.id}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                active
                  ? 'border-dark-gold/60 bg-dark-gold/10'
                  : 'border-dark-border/70 bg-dark-bg/40 hover:border-dark-border-hover hover:bg-dark-hover/40'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelect(b)}
                title={t('map.deposits.focusBlock')}
                className="flex-1 min-w-0 flex items-center gap-2 text-left"
              >
                <span className="text-[11px] font-mono text-skin-dark w-5 shrink-0">#{i + 1}</span>
                <Crosshair size={13} className={`shrink-0 ${active ? 'text-dark-gold' : 'text-skin-muted'}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono text-skin-base tabular-nums">{coords}</span>
                    {b.satellite && !hideSatellite && (
                      <span className="text-[11px] text-skin-muted truncate">{satelliteName(b.satellite, lang)}</span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2.5 text-[11px] text-skin-muted tabular-nums">
                    {b.distance != null && b.direction && (
                      <span className="text-dark-gold font-medium">
                        {COMPASS_ARROW[b.direction]} {t('map.deposits.distanceCells', { n: b.distance.toLocaleString(locale) })}
                      </span>
                    )}
                    <span title={t('map.deposits.blockSeenHint')}>
                      {t('map.deposits.blockSeen', { age: relativeTime(new Date(b.capturedAt).toISOString(), locale) })}
                    </span>
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onCopy(b.target)}
                title={t('map.deposits.copyCoords')}
                aria-label={`${t('map.deposits.copyCoords')}: ${coords}`}
                className="p-1.5 rounded text-skin-muted hover:text-dark-gold hover:bg-dark-hover transition-colors shrink-0"
              >
                <Copy size={12} />
              </button>
            </div>
          )
        })}
      </div>
      {more > 0 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[11px] text-dark-gold hover:underline">
          {showAll ? t('common.showLess', { defaultValue: 'Скрыть' }) : `+${more}`}
        </button>
      )}
    </div>
  )
}

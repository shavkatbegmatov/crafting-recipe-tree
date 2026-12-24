import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Pickaxe } from 'lucide-react'
import { useNow } from '../../hooks/useNow'
import ItemImageIcon from '../ui/ItemImageIcon'
import type { BotExtractionItem } from '../../api/map'
import {
  formatMiningDuration, formatMiningRate, miningElapsed, miningValuePerHour, type BotMining,
} from '../../utils/botMining'
import { formatBotCargo } from '../../utils/mapBots'
import { formatPrice } from '../../utils/market'
import type { SaleRevenue } from '../../utils/miningValue'

export interface MiningItemLabel {
  name: string
  imageUrl: string | null
}

interface Props {
  mining: BotMining
  /** Bot hozir qazayaptimi (taymer yuradi). */
  running: boolean
  open: boolean
  onToggle: () => void
  itemLabel: (code: string) => MiningItemLabel
  sale: SaleRevenue
  locale: string
}

/** Ixcham qatorda nomi bilan ko'rsatiladigan minerallar soni (qolgani "+N"). */
const NAMED = 3

/**
 * Bot qazayotgan minerallar (o'yindagi «Добыча» paneli kabi): ixcham qator — hozir qazilayotganlar
 * va seans taymeri; ochilganda — seans jami, hozirgi tezlik, soatiga qiymat va olinmay qolganlar.
 */
export default function BotMiningInfo({
  mining, running, open, onToggle, itemLabel, sale, locale,
}: Props) {
  const { t } = useTranslation()
  const now = useNow(1000)
  const elapsed = miningElapsed(mining, now, running)
  const shown = mining.active.length > 0 ? mining.active : mining.earlier
  const total = mining.active.length + mining.earlier.length
  const more = total - Math.min(NAMED, shown.length)
  const value = miningValuePerHour(mining, sale)
  const kg = t('map.botStatus.kg')

  const row = (i: BotExtractionItem, dim: boolean) => {
    const label = itemLabel(i.code)
    return (
      <Fragment key={i.code}>
        <span className={`flex items-center gap-1 min-w-0 ${dim ? 'text-skin-dark' : 'text-skin-base'}`}>
          <ItemImageIcon imageUrl={label.imageUrl} alt={label.name} size={14} />
          <span className="truncate" title={label.name}>{label.name}</span>
        </span>
        <span className={`text-right ${dim ? 'text-skin-dark' : 'text-skin-muted'}`}>
          {formatBotCargo(i.amount, locale)}
        </span>
        <span className={`text-right ${dim ? 'text-skin-dark' : 'text-emerald-300'}`}>
          {i.rate > 0 ? formatMiningRate(i.rate, locale) : '—'}
        </span>
      </Fragment>
    )
  }

  return (
    <div className="space-y-1" data-testid="bot-mining">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        title={t('map.botMining.toggle')}
        className="w-full flex items-start gap-1.5 text-[10px] leading-4 text-skin-muted hover:text-dark-gold
          transition-colors text-left"
      >
        <Pickaxe
          size={10}
          className={`shrink-0 mt-[3px] ${running ? 'text-emerald-300' : 'text-skin-dark'}`}
          aria-hidden="true"
        />
        {/* Tor panelda nomlar kesilmaydi — keyingi qatorga o'tadi */}
        <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-1.5">
          {shown.slice(0, NAMED).map((i, k) => {
            const label = itemLabel(i.code)
            return (
              <span key={i.code} className="inline-flex items-center gap-0.5 max-w-full">
                <ItemImageIcon imageUrl={label.imageUrl} alt="" size={12} />
                <span
                  className={`truncate ${mining.active.length === 0 ? 'text-skin-dark'
                    : k === 0 ? 'text-skin-base font-medium' : ''}`}
                >
                  {label.name}
                </span>
              </span>
            )
          })}
          {more > 0 && <span className="text-skin-dark">+{more}</span>}
        </span>
        <span
          className="shrink-0 tabular-nums text-skin-dark"
          title={t('map.botMining.session', { time: formatMiningDuration(elapsed) })}
        >
          {formatMiningDuration(elapsed)}
        </span>
        <ChevronDown
          size={10}
          className={`shrink-0 mt-[3px] transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div className="pl-2 border-l border-dark-border space-y-1 text-[10px]">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-2 gap-y-0.5 items-center tabular-nums">
            <span className="text-skin-dark">{t('map.botMining.colItem')}</span>
            <span className="text-right text-skin-dark" title={t('map.botMining.colTotalHint')}>
              {t('map.botMining.colTotal')}
            </span>
            <span className="text-right text-skin-dark" title={t('map.botMining.rateHint')}>
              {t('map.botMining.colRate')}
            </span>
            {mining.active.map((i) => row(i, false))}
            {mining.earlier.length > 0 && (
              <span className="col-span-3 pt-0.5 text-skin-dark italic">{t('map.botMining.earlier')}</span>
            )}
            {mining.earlier.map((i) => row(i, true))}
          </div>
          {value != null && value >= 1 && (
            <p className="text-green-300/90 tabular-nums" title={t('map.botMining.valueHint')}>
              {t('map.botMining.valuePerHour', { value: formatPrice(value, locale) })}
            </p>
          )}
          {mining.missed.length > 0 && (
            <p className="text-amber-300/90" title={t('map.botMining.missedHint')}>
              {t('map.botMining.missed')}:{' '}
              {mining.missed
                .map((i) => `${itemLabel(i.code).name} ${formatBotCargo(i.missed ?? 0, locale)} ${kg}`)
                .join(', ')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

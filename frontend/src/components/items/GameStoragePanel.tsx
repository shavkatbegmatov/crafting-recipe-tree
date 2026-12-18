import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, ChevronDown, ChevronRight, Coins, Home, RefreshCw, Route, Warehouse } from 'lucide-react'
import type { GameStorage } from '../../api/gameStorage'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useMarketBases, useMarketLatest } from '../../hooks/useMarket'
import { WIDE_SPREAD, type PriceSide } from '../../utils/craftProfit'
import { formatKg, formatPrice, humanizeCode, intlLocale, relativeTime } from '../../utils/market'
import { defaultHub, grandTotal, itemValue, priceIndex, storageTotal } from '../../utils/storageValue'
import ItemImageIcon from '../ui/ItemImageIcon'

interface Props {
  storages: GameStorage[]
  /** Uy bazasi ombori inventarga yozilgan — sahifadagi ro'yxatni serverdan qayta olish. */
  onReloadInventory: () => void
  reloading: boolean
}

/** Qiymat sozlamalari brauzerda eslab qolinadi. */
const HUB_KEY = 'storageValue.hub'
const SIDE_KEY = 'storageValue.side'

/**
 * O'yindagi baza omborlari (recorder yuborgan oxirgi holat) va ularning bozor qiymati. Uy bazasi
 * ombori inventarga avtomatik yoziladi — shu sababli u birinchi va ochiq turadi.
 */
export default function GameStoragePanel({ storages, onReloadInventory, reloading }: Props) {
  const { t, i18n } = useTranslation()
  const { getField } = useLocalizedField()
  const locale = intlLocale(i18n.language)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [chosenHub, setChosenHub] = useState<string | null>(() => localStorage.getItem(HUB_KEY))
  const [side, setSide] = useState<PriceSide>(() => (localStorage.getItem(SIDE_KEY) === 'ask' ? 'ask' : 'bid'))

  const bases = useMarketBases(storages.length > 0)
  const hub = defaultHub(storages, bases.data ?? [], chosenHub)
  const latest = useMarketLatest(hub)
  const index = useMemo(() => priceIndex(latest.data?.items ?? []), [latest.data])
  const total = useMemo(() => grandTotal(storages, index, side), [storages, index, side])
  const hasPrices = (latest.data?.items.length ?? 0) > 0

  const pickHub = (id: string) => {
    setChosenHub(id)
    localStorage.setItem(HUB_KEY, id)
  }
  const pickSide = (s: PriceSide) => {
    setSide(s)
    localStorage.setItem(SIDE_KEY, s)
  }

  if (storages.length === 0) return null

  return (
    <section className="panel p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-skin-base flex items-center gap-1.5">
            <Warehouse size={15} className="text-dark-gold" /> {t('inventory.gameStorage.title')}
          </h2>
          <p className="text-xs text-skin-muted mt-0.5">{t('inventory.gameStorage.hint')}</p>
        </div>
        <button
          type="button"
          onClick={onReloadInventory}
          disabled={reloading}
          className="shrink-0 flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-dark-border
            text-skin-muted hover:text-skin-base hover:border-dark-border-hover transition-colors disabled:opacity-50"
        >
          <RefreshCw size={11} className={reloading ? 'animate-spin' : ''} /> {t('inventory.gameStorage.reload')}
        </button>
      </div>

      {/* Bozor qiymati: jami + hab va narx tomoni */}
      {(bases.data?.length ?? 0) > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded border border-dark-border bg-dark-bg/40 px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0" title={t('inventory.gameStorage.valueHint')}>
            <Coins size={14} className="text-dark-gold self-center shrink-0" />
            <span className="text-xs text-skin-muted">{t('inventory.gameStorage.value')}</span>
            <span className="text-base font-mono text-dark-gold">
              {hasPrices ? `${formatPrice(total.value, locale)} ₣` : '—'}
            </span>
            {hasPrices && total.unpriced > 0 && (
              <span className="text-[11px] text-skin-dark">· {t('inventory.gameStorage.unpriced', { count: total.unpriced })}</span>
            )}
            {hasPrices && total.partial > 0 && (
              <span className="text-[11px] text-amber-400" title={t('inventory.gameStorage.partialHint')}>
                · {t('inventory.gameStorage.partial', { count: total.partial })}
              </span>
            )}
            <Link
              to="/trade?mode=storage"
              className="self-center inline-flex items-center gap-1 text-[11px] text-skin-muted hover:text-dark-gold whitespace-nowrap"
            >
              <Route size={11} /> {t('trade.storageLink')}
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <label className="flex items-center gap-1.5 text-[11px] text-skin-muted">
              {t('inventory.gameStorage.priceHub')}
              <select
                value={hub ?? ''}
                onChange={(e) => pickHub(e.target.value)}
                className="bg-dark-bg border border-dark-border rounded px-1.5 py-1 text-xs text-skin-base max-w-[12rem]
                  focus:outline-none focus:border-dark-gold/50"
              >
                {bases.data?.map((b) => (
                  <option key={b.id} value={b.id}>{b.name || b.id.slice(0, 8)}</option>
                ))}
              </select>
            </label>
            <SideChip active={side === 'bid'} onClick={() => pickSide('bid')}>{t('inventory.gameStorage.sideBid')}</SideChip>
            <SideChip active={side === 'ask'} onClick={() => pickSide('ask')}>{t('inventory.gameStorage.sideAsk')}</SideChip>
          </div>
        </div>
      )}

      {storages.map((s) => {
        const isOpen = open[s.baseId] ?? s.home
        const unknown = s.items.filter((i) => i.itemId == null).length
        const sTotal = storageTotal(s.items, index, side)
        return (
          <div key={s.baseId} className="rounded border border-dark-border bg-dark-bg/40">
            {/* Telefonda qiymat va vaqt sig'masa, nomdan keyin alohida qatorga o'tadi */}
            <button
              type="button"
              onClick={() => setOpen((o) => ({ ...o, [s.baseId]: !isOpen }))}
              aria-expanded={isOpen}
              className="w-full flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-2 text-left"
            >
              {isOpen ? <ChevronDown size={14} className="text-skin-muted" /> : <ChevronRight size={14} className="text-skin-muted" />}
              <span className="text-sm text-skin-base truncate">{s.baseName || s.baseId}</span>
              {s.home && (
                <span className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-dark-gold/15 text-dark-gold border border-dark-gold/30 shrink-0">
                  <Home size={10} /> {t('inventory.gameStorage.home')}
                </span>
              )}
              <span className="ml-auto flex items-center gap-2 shrink-0">
                {hasPrices && sTotal.priced > 0 && (
                  <span className="text-xs font-mono text-dark-gold" title={t('inventory.gameStorage.value')}>
                    {formatPrice(sTotal.value, locale)} ₣
                  </span>
                )}
                <span className="text-[11px] text-skin-dark">
                  {t('inventory.gameStorage.itemsCount', { count: s.items.length })} ·{' '}
                  <span title={new Date(s.capturedAt).toLocaleString(locale)}>
                    {relativeTime(s.capturedAt, locale)}
                  </span>
                </span>
              </span>
            </button>
            {isOpen && (
              <div className="px-3 pb-3 space-y-2">
                {s.items.length === 0 ? (
                  <p className="text-xs text-skin-dark py-2">{t('inventory.gameStorage.empty')}</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                    {s.items.map((it) => {
                      const v = itemValue(it, index, side)
                      const wide = v.spread != null && v.spread >= WIDE_SPREAD
                      const qtyUnit = it.pieces ? t('inventory.gameStorage.pcs') : t('inventory.gameStorage.kg')
                      const unitPrice = v.price == null ? '' : `${formatPrice(v.price, locale)} ${it.pieces ? t('market.unitPcs') : t('market.unit')}`
                      return (
                        <div key={it.code} className="flex items-center gap-2 py-0.5 text-sm min-w-0">
                          <ItemImageIcon imageUrl={it.imageUrl} alt={it.code} size={18} />
                          {it.itemId != null ? (
                            <Link to={`/items/${it.itemId}`} className="flex-1 truncate text-skin-base hover:text-skin-accent">
                              {getField(it, 'name') || humanizeCode(it.code)}
                            </Link>
                          ) : (
                            <span className="flex-1 truncate text-skin-muted" title={t('inventory.gameStorage.notInCatalog')}>
                              {humanizeCode(it.code)}
                            </span>
                          )}
                          <span className="font-mono text-xs text-dark-gold shrink-0">
                            {formatKg(it.amountKg, locale)} {qtyUnit}
                          </span>
                          {hasPrices && (
                            <span
                              className={`font-mono text-[11px] shrink-0 w-20 text-right inline-flex items-center justify-end gap-1 ${
                                v.unsold > 0 ? 'text-amber-400' : 'text-skin-muted'
                              }`}
                              title={
                                v.price == null
                                  ? t('inventory.gameStorage.noPrice')
                                  : (side === 'bid' ? t('inventory.gameStorage.avgPrice', { price: unitPrice }) : unitPrice)
                                    + (v.unsold > 0
                                      ? ` · ${t('inventory.gameStorage.itemPartial', {
                                        sold: formatKg(it.amountKg - v.unsold, locale),
                                        total: formatKg(it.amountKg, locale),
                                        unit: qtyUnit,
                                      })}`
                                      : '')
                                    + (wide ? ` · ${t('profit.spread', { ratio: Math.round(v.spread!) })}` : '')
                              }
                            >
                              {wide && <AlertTriangle size={10} className="text-amber-400" aria-hidden="true" />}
                              {v.value == null ? '—' : `${formatPrice(v.value, locale)} ₣`}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
                {unknown > 0 && (
                  <p className="text-[11px] text-skin-dark">{t('inventory.gameStorage.unknownHint', { count: unknown })}</p>
                )}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

function SideChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`text-[11px] px-2 py-1 rounded-md border transition-colors ${
        active
          ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
          : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
      }`}
    >
      {children}
    </button>
  )
}

import { useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import axios from 'axios'
import { BellRing, BellPlus, Trash2 } from 'lucide-react'
import type { AlertDirection, AlertSide, PriceAlert } from '../../api/priceAlerts'
import { useCreatePriceAlert, useDeletePriceAlert, usePriceAlerts } from '../../hooks/usePriceAlerts'
import type { HubQuote } from '../../utils/itemMarket'
import { formatPrice, parseAmount, relativeTime } from '../../utils/market'
import { alertKey, alertNow, defaultDirection } from '../../utils/priceAlerts'
import { hubLabel, type HubBook } from '../../utils/trade'
import TelegramConnect from './TelegramConnect'

const fieldCls =
  'bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base focus:outline-none focus:border-dark-gold/50'

/** Forma ochilganda chegara: tomondagi eng yaxshi joriy narx (sotish — eng qimmat, xarid — eng arzon). */
function suggested(quotes: HubQuote[], side: AlertSide): string {
  const prices = quotes
    .map((q) => (side === 'bid' ? q.price.bestBid : q.price.bestAsk))
    .filter((v): v is number => v != null)
  if (prices.length === 0) return ''
  const v = side === 'bid' ? Math.max(...prices) : Math.min(...prices)
  return String(Math.round(v * 100) / 100)
}

/**
 * Item sahifasidagi market paneli ichida: shu item uchun narx shartlari. Shart bajarilsa
 * (recorder yangi narxlarni yuborganda tekshiriladi) bildirishnoma keladi.
 */
export default function ItemPriceAlerts({ code, quotes, hubs, priceUnit, locale }: {
  /** Saqlanadigan o'yin kodi (hablarda yozilishi farq qilsa ham kalit bir xil) */
  code: string
  quotes: HubQuote[]
  hubs: HubBook[]
  priceUnit: string
  locale: string
}) {
  const { t } = useTranslation()
  const { data: all = [] } = usePriceAlerts()
  const create = useCreatePriceAlert()
  const remove = useDeletePriceAlert()

  const keys = useMemo(() => new Set(quotes.map((q) => alertKey(q.price.code))), [quotes])
  const mine = useMemo(() => all.filter((a) => keys.has(alertKey(a.itemCode))), [all, keys])

  const [open, setOpen] = useState(false)
  const [side, setSide] = useState<AlertSide>('bid')
  const [direction, setDirection] = useState<AlertDirection>('above')
  const [threshold, setThreshold] = useState('')
  const [hub, setHub] = useState('')
  const [invalid, setInvalid] = useState(false)

  const startForm = () => {
    setSide('bid')
    setDirection(defaultDirection('bid'))
    setThreshold(suggested(quotes, 'bid'))
    setHub('')
    setInvalid(false)
    create.reset()
    setOpen(true)
  }

  const changeSide = (s: AlertSide) => {
    setSide(s)
    setDirection(defaultDirection(s))
    setThreshold(suggested(quotes, s))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const value = parseAmount(threshold)
    setInvalid(value == null)
    if (value == null) return
    create.mutate(
      { itemCode: code, side, direction, threshold: value, baseId: hub || null },
      { onSuccess: () => setOpen(false) },
    )
  }

  const createError = create.isError
    ? axios.isAxiosError(create.error) && create.error.response?.status === 409
      ? t('priceAlerts.limit')
      : t('priceAlerts.error')
    : null

  return (
    <div className="mt-4 pt-3 border-t border-dark-border/40" data-testid="item-price-alerts">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h3 className="text-xs font-semibold text-skin-base flex items-center gap-1.5">
          <BellRing size={14} className="text-skin-muted" aria-hidden="true" />
          {t('priceAlerts.title')}
        </h3>
        {!open && (
          <button
            type="button"
            onClick={startForm}
            className="text-[11px] text-skin-muted hover:text-dark-gold inline-flex items-center gap-1"
          >
            <BellPlus size={12} aria-hidden="true" />
            {t('priceAlerts.add')}
          </button>
        )}
      </div>
      {mine.length === 0 && !open && <p className="text-[11px] text-skin-dark">{t('priceAlerts.hint')}</p>}

      {mine.length > 0 && (
        <ul className="space-y-1 mb-2">
          {mine.map((a) => (
            <AlertRow
              key={a.id}
              alert={a}
              hubs={hubs}
              priceUnit={priceUnit}
              locale={locale}
              deleting={remove.isPending && remove.variables === a.id}
              onDelete={() => remove.mutate(a.id)}
            />
          ))}
        </ul>
      )}

      {open && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2 mt-2" aria-label={t('priceAlerts.add')}>
          <label className="flex flex-col gap-0.5 text-[10px] text-skin-muted">
            {t('priceAlerts.side')}
            <select value={side} onChange={(e) => changeSide(e.target.value as AlertSide)} className={fieldCls}>
              <option value="bid">{t('priceAlerts.sideBid')}</option>
              <option value="ask">{t('priceAlerts.sideAsk')}</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] text-skin-muted">
            {t('priceAlerts.direction')}
            <select
              value={direction}
              onChange={(e) => setDirection(e.target.value as AlertDirection)}
              className={fieldCls}
            >
              <option value="above">{t('priceAlerts.above')}</option>
              <option value="below">{t('priceAlerts.below')}</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] text-skin-muted">
            {t('priceAlerts.threshold')}, {priceUnit}
            <input
              inputMode="decimal"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              aria-invalid={invalid}
              className={`${fieldCls} w-24 text-right tabular-nums ${invalid ? 'border-red-400' : ''}`}
            />
          </label>
          <label className="flex flex-col gap-0.5 text-[10px] text-skin-muted">
            {t('priceAlerts.hub')}
            <select value={hub} onChange={(e) => setHub(e.target.value)} className={fieldCls}>
              <option value="">{t('priceAlerts.anyHub')}</option>
              {quotes.map((q) => (
                <option key={q.hubId} value={q.hubId}>{hubLabel({ id: q.hubId, name: q.hubName })}</option>
              ))}
            </select>
          </label>
          <div className="flex gap-1.5">
            <button
              type="submit"
              disabled={create.isPending}
              className="px-3 py-1 rounded bg-dark-gold/20 text-dark-gold text-xs hover:bg-dark-gold/30 disabled:opacity-50"
            >
              {t('priceAlerts.create')}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2 py-1 rounded text-xs text-skin-muted hover:text-skin-base"
            >
              {t('priceAlerts.cancel')}
            </button>
          </div>
          {(invalid || createError) && (
            <p role="alert" className="basis-full text-[11px] text-red-400">
              {invalid ? t('priceAlerts.invalid') : createError}
            </p>
          )}
          <p className="basis-full text-[10px] text-skin-dark">{t('priceAlerts.howItWorks')}</p>
        </form>
      )}

      {/* Bildirishnoma Telegram'ga ham — shart bor yoki qo'shilayotgan bo'lsa */}
      {(open || mine.length > 0) && <TelegramConnect compact className="mt-2" type="PRICE_ALERT" />}
    </div>
  )
}

function AlertRow({ alert, hubs, priceUnit, locale, deleting, onDelete }: {
  alert: PriceAlert
  hubs: HubBook[]
  priceUnit: string
  locale: string
  deleting: boolean
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const now = alertNow(hubs, alert)
  const hub = alert.baseId ? hubs.find((h) => h.id === alert.baseId) : undefined
  const sideLabel = alert.side === 'bid' ? t('priceAlerts.sideBidShort') : t('priceAlerts.sideAskShort')
  const sign = alert.direction === 'above' ? '≥' : '≤'
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
      <span className="text-skin-base">
        {sideLabel} {sign} <span className="tabular-nums">{formatPrice(alert.threshold, locale)}</span>
        <span className="text-[10px] text-skin-dark"> {priceUnit}</span>
      </span>
      <span className="text-[11px] text-skin-muted">
        · {alert.baseId ? hubLabel(hub ?? { id: alert.baseId, name: null }) : t('priceAlerts.anyHub')}
      </span>
      {now.price != null && (
        <span className={`text-[11px] tabular-nums ${now.met ? 'text-green-400' : 'text-skin-muted'}`}>
          · {t('priceAlerts.now', { price: formatPrice(now.price, locale) })}
        </span>
      )}
      {alert.triggered ? (
        <span
          className="text-[10px] px-1.5 rounded bg-green-500/15 text-green-400"
          title={t('priceAlerts.triggeredHint', {
            price: formatPrice(alert.lastPrice, locale),
            time: alert.lastTriggeredAt ? relativeTime(alert.lastTriggeredAt, locale) : '—',
          })}
        >
          {t('priceAlerts.triggered')}
        </span>
      ) : (
        <span className="text-[10px] px-1.5 rounded bg-dark-border/40 text-skin-muted" title={t('priceAlerts.waitingHint')}>
          {t('priceAlerts.waiting')}
        </span>
      )}
      <button
        type="button"
        onClick={onDelete}
        disabled={deleting}
        className="ml-auto text-skin-dark hover:text-red-400 disabled:opacity-50"
        aria-label={t('priceAlerts.delete')}
        title={t('priceAlerts.delete')}
      >
        <Trash2 size={12} aria-hidden="true" />
      </button>
    </li>
  )
}

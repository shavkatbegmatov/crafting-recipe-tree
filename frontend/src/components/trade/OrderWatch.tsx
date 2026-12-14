import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, UserRound } from 'lucide-react'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import TelegramConnect from '../market/TelegramConnect'
import type { MarketItemPrice } from '../../api/market'
import { useDeleteOrderWatch, useOrderWatch, useSaveOrderWatch } from '../../hooks/useOrderWatch'
import { formatKg, formatPrice } from '../../utils/market'
import { myOrders, ownerNames, type MyOrder, type Status } from '../../utils/myOrders'
import { hubLabel, isStale, STALE_HOURS, type HubBook } from '../../utils/trade'
import { toast } from '../../utils/toast'

const marketLink = (base: string, code: string) =>
  `/market?base=${encodeURIComponent(base)}&item=${encodeURIComponent(code)}`

const STATUS_CLS: Record<Status, string> = {
  undercut: 'text-red-400',
  tied: 'text-amber-400',
  best: 'text-green-400',
}

/**
 * «Мои ордера»: o'yindagi nik bo'yicha barcha hablardagi orderlaringiz (hisob: utils/myOrders.ts) —
 * kim narxingizdan o'zib ketgani, qanchaga va qancha hajm oldingizda turgani. Nik va bildirishnoma
 * backend'da saqlanadi: recorder yangi narx yuborganda o'zib ketilgan orderlar haqida saytda va
 * Telegram'da xabar keladi.
 */
export default function OrderWatch({ hubs, nameOf, matches, locale }: {
  hubs: HubBook[]
  nameOf: (m: MarketItemPrice) => string
  matches: (m: MarketItemPrice) => boolean
  locale: string
}) {
  const { t } = useTranslation()
  const { data } = useOrderWatch()
  const save = useSaveOrderWatch()
  const remove = useDeleteOrderWatch()
  const enabled = !!data?.enabled
  const savedNick = enabled ? data?.nick ?? '' : ''
  const savedAlerts = enabled ? !!data?.alerts : true
  const [nick, setNick] = useState('')
  const [alerts, setAlerts] = useState(true)
  const [onlyBeaten, setOnlyBeaten] = useState(false)

  // Saqlangan nik maydonga yuklanganda (va keyingi saqlashlardan keyin) qo'yiladi
  useEffect(() => {
    setNick(savedNick)
    setAlerts(savedAlerts)
  }, [savedNick, savedAlerts])

  const typed = nick.trim()
  // Jadval yozilayotgan nik bo'yicha — saqlashdan oldin nik to'g'riligini ko'rish mumkin
  const orders = useMemo(() => myOrders(hubs, typed), [hubs, typed])
  const names = useMemo(() => ownerNames(hubs), [hubs])
  const beaten = orders.filter((o) => o.status === 'undercut').length
  const rows = orders.filter((o) => (!onlyBeaten || o.status === 'undercut') && matches(o.item))
  const hubById = new Map(hubs.map((h) => [h.id, h]))

  const busy = save.isPending || remove.isPending
  const dirty = typed !== savedNick || alerts !== savedAlerts
  const submit = () => {
    if (!typed) return
    save.mutate({ nick: typed, alerts }, { onSuccess: () => toast.success(t('orders.savedToast')) })
  }
  const drop = () => remove.mutate(undefined, { onSuccess: () => toast.success(t('orders.removedToast')) })

  const status = !enabled ? t('orders.statusNone') : savedAlerts ? t('orders.statusAlerts') : t('orders.statusNoAlerts')

  return (
    <div className="space-y-3">
      <section className="panel p-4 space-y-2" aria-labelledby="order-watch-title" data-testid="order-watch">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="order-watch-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
            <UserRound size={16} className="text-dark-gold" />
            {t('orders.title')}
          </h2>
          <span className={`text-[11px] ${enabled ? 'text-green-400' : 'text-skin-dark'}`} data-testid="order-watch-status">
            {status}
          </span>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <label className="flex items-center gap-1.5 text-[11px] text-skin-muted" title={t('orders.nickHint')}>
              {t('orders.nick')}
              <input
                value={nick}
                onChange={(e) => setNick(e.target.value)}
                list="order-watch-nicks"
                maxLength={64}
                autoComplete="off"
                spellCheck={false}
                className="w-40 bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base
                  placeholder:text-skin-dark focus:outline-none focus:border-dark-gold/50"
              />
              <datalist id="order-watch-nicks">
                {names.map((n) => <option key={n} value={n} />)}
              </datalist>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-skin-muted cursor-pointer" title={t('orders.alertsHint')}>
              <input
                type="checkbox"
                checked={alerts}
                onChange={(e) => setAlerts(e.target.checked)}
                className="accent-dark-gold"
              />
              {t('orders.alerts')}
            </label>
            <button
              type="submit"
              disabled={busy || !typed || (enabled && !dirty)}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30
                hover:bg-dark-gold/25 transition-colors disabled:opacity-50 disabled:pointer-events-none"
            >
              {t('orders.save')}
            </button>
            {enabled && (
              <button
                type="button"
                onClick={drop}
                disabled={busy}
                className="text-[11px] text-skin-muted hover:text-red-400 disabled:opacity-50"
              >
                {t('orders.remove')}
              </button>
            )}
          </form>
          {enabled && savedAlerts && <TelegramConnect compact type="ORDER_UNDERCUT" />}
        </div>
        <p className="text-[11px] text-skin-dark">{t('orders.intro')}</p>
        {alerts && <p className="text-[11px] text-skin-dark">{t('orders.alertsHint')}</p>}
      </section>

      {typed !== '' && (orders.length === 0 ? (
        <div className="panel py-10 px-4 text-center text-sm text-skin-dark" data-testid="order-watch-empty">
          {t('orders.notFound', { nick: typed })}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="text-[11px] text-skin-muted" data-testid="order-watch-summary">
              {t('orders.summary', { count: orders.length, beaten })}
            </p>
            <Chip active={onlyBeaten} onClick={() => setOnlyBeaten((v) => !v)}>{t('orders.onlyBeaten')}</Chip>
          </div>
          <OrdersTable rows={rows} hubById={hubById} nameOf={nameOf} locale={locale} onlyBeaten={onlyBeaten} />
        </>
      ))}
      <p className="text-[11px] text-skin-dark">{t('orders.footnote')}</p>
    </div>
  )
}

function OrdersTable({ rows, hubById, nameOf, locale, onlyBeaten }: {
  rows: MyOrder[]
  hubById: Map<string, HubBook>
  nameOf: (m: MarketItemPrice) => string
  locale: string
  onlyBeaten: boolean
}) {
  const { t } = useTranslation()
  const unit = (o: MyOrder) => (o.item.pieces ? t('market.pcs') : t('market.kg'))
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-dark-card">
            <tr className="text-skin-muted border-b border-dark-border">
              <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
              <th className="text-left font-normal px-2 py-2">{t('deals.colHub')}</th>
              <th className="text-left font-normal px-2 py-2">{t('orders.colSide')}</th>
              <th className="text-right font-normal px-2 py-2">{t('orders.colMine')}</th>
              <th className="text-right font-normal px-2 py-2">{t('orders.colAmount')}</th>
              <th className="text-right font-normal px-2 py-2">{t('orders.colRival')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('orders.aheadHint')}>{t('orders.colAhead')}</th>
              <th className="text-left font-normal px-2 py-2">{t('orders.colStatus')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const name = nameOf(o.item)
              const stale = isStale(o.capturedAt)
              return (
                <tr
                  key={`${o.hubId}|${o.item.code}|${o.side}`}
                  className="border-b border-dark-border/40 hover:bg-dark-hover"
                  data-testid="my-order-row"
                >
                  <td className="px-3 py-1.5">
                    <Link
                      to={marketLink(o.hubId, o.item.code)}
                      title={t('deals.openMarket')}
                      className="flex items-center gap-2 text-skin-base hover:text-dark-gold"
                    >
                      <ItemImageIcon imageUrl={o.item.imageUrl} alt={name} size={20} />
                      <span className="truncate">{name}</span>
                    </Link>
                  </td>
                  <td className="px-2 py-1.5 text-[11px] text-skin-muted whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1 ${stale ? 'text-amber-400' : ''}`}>
                      {stale && (
                        <span title={t('orders.stale', { hours: STALE_HOURS })} className="inline-flex">
                          <AlertTriangle size={10} aria-hidden="true" />
                          <span className="sr-only">{t('orders.stale', { hours: STALE_HOURS })}</span>
                        </span>
                      )}
                      {hubLabel(hubById.get(o.hubId))}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-[11px] text-skin-muted whitespace-nowrap">
                    {o.side === 'ask' ? t('orders.sideAsk') : t('orders.sideBid')}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-base">
                    {formatPrice(o.myPrice, locale)}
                  </td>
                  <td
                    className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-base"
                    title={o.myCount > 1 ? t('orders.myCount', { n: o.myCount }) : undefined}
                  >
                    {formatKg(o.myAmount, locale)} <span className="text-[10px] text-skin-dark">{unit(o)}</span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-base">
                    {o.rivalPrice == null ? (
                      <span className="text-skin-dark">{t('orders.noRival')}</span>
                    ) : (
                      <>
                        {formatPrice(o.rivalPrice, locale)}
                        <span className="text-[10px] text-skin-dark"> · {o.rivalNpc && !o.rivalOwner ? 'NPC' : o.rivalOwner ?? '—'}</span>
                      </>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-muted">
                    {o.aheadAmount > 0
                      ? <>{formatKg(o.aheadAmount, locale)} <span className="text-[10px] text-skin-dark">{unit(o)}</span></>
                      : <span className="text-skin-dark">—</span>}
                  </td>
                  <td className={`px-2 py-1.5 text-[11px] whitespace-nowrap ${STATUS_CLS[o.status]}`} data-testid="my-order-status">
                    {o.status === 'undercut'
                      ? t('orders.undercut', { pct: formatGap(o.gapPct ?? 0, locale) })
                      : t(`orders.${o.status}`)}
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-skin-dark">
                  {onlyBeaten ? t('orders.noBeaten') : t('orders.noMatch')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Farq foizi: kichiklarida bir kasr ("0,4"), kattalarida butun. */
function formatGap(v: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: v >= 10 ? 0 : 1, minimumFractionDigits: 0 }).format(v)
}

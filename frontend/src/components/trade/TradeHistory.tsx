import { useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Bell, Download, Plus, Receipt, Trash2, X } from 'lucide-react'
import type { MarketDealItemSummary, MarketDealRow } from '../../api/marketDeals'
import { useItems } from '../../hooks/useItems'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useCreateManualDeal, useDeleteMarketDeal, useMarketDealHistory } from '../../hooks/useMarketDeals'
import { downloadDealsCsv } from '../../utils/dealHistoryCsv'
import { formatKg, formatPrice, formatSigned, humanizeCode } from '../../utils/market'
import { hubLabel, type HubBook } from '../../utils/trade'
import { toast } from '../../utils/toast'
import Chip from '../ui/Chip'
import GameCombobox from '../ui/GameCombobox'
import ItemImageIcon from '../ui/ItemImageIcon'
import Spinner from '../ui/Spinner'

interface Named {
  code: string
  name: string | null
  nameUz: string | null
  nameEn: string | null
  nameUzCyr: string | null
}

type ViewTab = 'list' | 'items'
type PeriodDays = 1 | 7 | 30 | undefined
type SideFilter = 'all' | 'ask' | 'bid'

const PERIODS: { labelKey: string; days: PeriodDays }[] = [
  { labelKey: 'tradeHistory.period24h', days: 1 },
  { labelKey: 'tradeHistory.period7d', days: 7 },
  { labelKey: 'tradeHistory.period30d', days: 30 },
  { labelKey: 'tradeHistory.periodAll', days: undefined },
]

const round2 = (v: number) => Math.round(v * 100) / 100

function summarizeDeals(rows: MarketDealRow[]) {
  let sellCount = 0
  let buyCount = 0
  let soldTotal = 0
  let boughtTotal = 0
  let cashbackTotal = 0
  const buckets = new Map<string, {
    row: MarketDealRow
    sellCount: number
    soldQty: number
    soldTotal: number
    buyCount: number
    boughtQty: number
    boughtTotal: number
    cashbackTotal: number
  }>()

  for (const r of rows) {
    const key = r.code.toLowerCase()
    let b = buckets.get(key)
    if (!b) {
      b = {
        row: r,
        sellCount: 0,
        soldQty: 0,
        soldTotal: 0,
        buyCount: 0,
        boughtQty: 0,
        boughtTotal: 0,
        cashbackTotal: 0,
      }
      buckets.set(key, b)
    }
    if (r.side === 'ask') {
      sellCount++
      soldTotal += r.total
      b.sellCount++
      b.soldQty += r.qty
      b.soldTotal += r.total
    } else {
      buyCount++
      boughtTotal += r.total
      b.buyCount++
      b.boughtQty += r.qty
      b.boughtTotal += r.total
    }
    cashbackTotal += r.cashback
    b.cashbackTotal += r.cashback
  }

  const sTotal = round2(soldTotal)
  const bTotal = round2(boughtTotal)
  const cTotal = round2(cashbackTotal)
  const byItem: MarketDealItemSummary[] = [...buckets.values()]
    .map((b) => {
      const iSold = round2(b.soldTotal)
      const iBought = round2(b.boughtTotal)
      const iCb = round2(b.cashbackTotal)
      const iSoldQty = round2(b.soldQty)
      const iBoughtQty = round2(b.boughtQty)
      return {
        code: b.row.code,
        itemId: b.row.itemId,
        name: b.row.name,
        nameUz: b.row.nameUz,
        nameEn: b.row.nameEn,
        nameUzCyr: b.row.nameUzCyr,
        imageUrl: b.row.imageUrl,
        pieces: b.row.pieces,
        sellCount: b.sellCount,
        soldQty: iSoldQty,
        soldTotal: iSold,
        avgSellPrice: iSoldQty > 0 ? round2(iSold / iSoldQty) : null,
        buyCount: b.buyCount,
        boughtQty: iBoughtQty,
        boughtTotal: iBought,
        avgBuyPrice: iBoughtQty > 0 ? round2(iBought / iBoughtQty) : null,
        cashbackTotal: iCb,
        netTotal: round2(iSold - iBought + iCb),
      }
    })
    .sort((a, b) => (b.soldTotal + b.boughtTotal) - (a.soldTotal + a.boughtTotal) || a.code.localeCompare(b.code))

  return {
    summary: {
      totalCount: rows.length,
      sellCount,
      buyCount,
      soldTotal: sTotal,
      boughtTotal: bTotal,
      cashbackTotal: cTotal,
      netTotal: round2(sTotal - bTotal + cTotal),
    },
    byItem,
  }
}

/**
 * «История сделок» (/trade?mode=history): sotish, xarid, keshbek va sof natija hisobi.
 */
export default function TradeHistory({ hubs, nameOf, matches, locale }: {
  hubs: HubBook[]
  nameOf: (x: Named) => string
  matches: (x: Named) => boolean
  locale: string
}) {
  const { t } = useTranslation()
  const { getField } = useLocalizedField()
  const { data: catalogItems } = useItems()

  const [days, setDays] = useState<PeriodDays>(30)
  const [side, setSide] = useState<SideFilter>('all')
  const [baseId, setBaseId] = useState('')
  const [view, setView] = useState<ViewTab>('list')
  const [formOpen, setFormOpen] = useState(false)

  // Qo'lda kiritish formasi
  const [mSide, setMSide] = useState<'ask' | 'bid'>('ask')
  const [mItemInput, setMItemInput] = useState('')
  const [mQty, setMQty] = useState('')
  const [mPrice, setMPrice] = useState('')
  const [mCashback, setMCashback] = useState('')
  const [mBaseId, setMBaseId] = useState('')
  const [mNote, setMNote] = useState('')

  const query = useMarketDealHistory({
    days,
    side: side === 'all' ? undefined : side,
    baseId: baseId || undefined,
  })
  const createManual = useCreateManualDeal()
  const removeDeal = useDeleteMarketDeal()

  const deals = query.data?.deals ?? []
  const filteredDeals = useMemo(() => deals.filter((d) => matches(d)), [deals, matches])
  const filteredAgg = useMemo(() => summarizeDeals(filteredDeals), [filteredDeals])
  const summary = filteredDeals.length === deals.length && query.data
    ? query.data.summary
    : filteredAgg.summary
  const byItem = filteredDeals.length === deals.length && query.data
    ? query.data.byItem
    : filteredAgg.byItem

  const hubOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const h of hubs) {
      map.set(h.id, hubLabel(h))
    }
    for (const d of deals) {
      if (d.baseId && !map.has(d.baseId)) {
        map.set(d.baseId, d.hub || `#${d.baseId.slice(-6)}`)
      }
    }
    return [...map.entries()]
  }, [hubs, deals])

  const itemChoices = useMemo(() => {
    const list = (catalogItems ?? []).filter((it) => !!it.gameCode)
    return list.map((it) => ({
      code: it.gameCode!,
      label: getField(it, 'name') || humanizeCode(it.gameCode!),
    }))
  }, [catalogItems, getField])

  const itemOptions = useMemo(
    () =>
      itemChoices.map((c) => ({
        value: c.label,
        label: c.label,
        sublabel: c.code !== c.label ? c.code : undefined,
      })),
    [itemChoices],
  )

  const resolvedManualCode = useMemo(() => {
    const raw = mItemInput.trim()
    if (!raw) return ''
    const byCode = itemChoices.find((c) => c.code.toLowerCase() === raw.toLowerCase())
    if (byCode) return byCode.code
    const byLabel = itemChoices.find((c) => c.label.toLowerCase() === raw.toLowerCase())
    return byLabel ? byLabel.code : raw
  }, [mItemInput, itemChoices])

  const qtyNum = Number(mQty.replace(',', '.'))
  const priceNum = Number(mPrice.replace(',', '.'))
  const cbNum = mCashback.trim() ? Number(mCashback.replace(',', '.')) : 0
  const previewTotal = Number.isFinite(qtyNum) && qtyNum > 0 && Number.isFinite(priceNum) && priceNum > 0
    ? round2(qtyNum * priceNum)
    : null

  const submitManual = (e: FormEvent) => {
    e.preventDefault()
    if (!resolvedManualCode || !Number.isFinite(qtyNum) || qtyNum <= 0 || !Number.isFinite(priceNum) || priceNum <= 0) {
      return
    }
    const hubMatch = hubOptions.find(([id]) => id === mBaseId)
    createManual.mutate(
      {
        code: resolvedManualCode,
        side: mSide,
        qty: qtyNum,
        price: priceNum,
        cashback: Number.isFinite(cbNum) && cbNum > 0 ? cbNum : 0,
        baseId: mBaseId || null,
        baseName: hubMatch ? hubMatch[1] : null,
        note: mNote.trim() || null,
      },
      {
        onSuccess: () => {
          toast.success(t('tradeHistory.savedToast'))
          setMItemInput('')
          setMQty('')
          setMPrice('')
          setMCashback('')
          setMNote('')
          setFormOpen(false)
        },
        onError: () => toast.error(t('common.error')),
      },
    )
  }

  const formatQty = (qty: number, pieces: boolean) =>
    pieces && Math.abs(qty - Math.round(qty)) < 1e-6
      ? Math.round(qty).toLocaleString(locale)
      : formatKg(qty, locale)

  const marketHref = (r: { baseId?: string | null; code: string }) =>
    r.baseId
      ? `/market?base=${encodeURIComponent(r.baseId)}&item=${encodeURIComponent(r.code)}`
      : `/market?item=${encodeURIComponent(r.code)}`

  return (
    <div className="space-y-4" data-testid="trade-history">
      {/* 4 ta KPI karta */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="panel p-3.5">
          <div className="text-[11px] text-skin-muted">{t('tradeHistory.kpiSold')}</div>
          <div className="text-lg font-mono font-semibold text-emerald-400 mt-0.5" data-testid="kpi-sold">
            +{formatPrice(summary.soldTotal, locale)} ₣
          </div>
          <div className="text-[11px] text-skin-dark mt-0.5">
            {t('tradeHistory.dealsCount', { n: summary.sellCount })}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="text-[11px] text-skin-muted">{t('tradeHistory.kpiBought')}</div>
          <div className="text-lg font-mono font-semibold text-amber-400 mt-0.5" data-testid="kpi-bought">
            {summary.boughtTotal > 0 ? `-${formatPrice(summary.boughtTotal, locale)}` : formatPrice(0, locale)} ₣
          </div>
          <div className="text-[11px] text-skin-dark mt-0.5">
            {t('tradeHistory.dealsCount', { n: summary.buyCount })}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="text-[11px] text-skin-muted">{t('tradeHistory.kpiNet')}</div>
          <div
            className={`text-lg font-mono font-semibold mt-0.5 ${summary.netTotal >= 0 ? 'text-green-400' : 'text-red-400'}`}
            data-testid="kpi-net"
          >
            {formatSigned(summary.netTotal, locale)} ₣
          </div>
          <div className="text-[11px] text-skin-dark mt-0.5">
            {t('tradeHistory.dealsCount', { n: summary.totalCount })}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="text-[11px] text-skin-muted">{t('tradeHistory.kpiCashback')}</div>
          <div className="text-lg font-mono font-semibold text-dark-gold mt-0.5" data-testid="kpi-cashback">
            +{formatPrice(summary.cashbackTotal, locale)} ₣
          </div>
          <div className="text-[11px] text-skin-dark mt-0.5">{t('tradeHistory.kpiCashbackHint')}</div>
        </div>
      </div>

      {/* Filtrlar va amallar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {PERIODS.map((p) => (
            <Chip key={p.labelKey} active={days === p.days} onClick={() => setDays(p.days)}>
              {t(p.labelKey)}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'ask', 'bid'] as SideFilter[]).map((s) => (
            <Chip key={s} active={side === s} onClick={() => setSide(s)}>
              {t(`tradeHistory.side_${s}`)}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Chip active={view === 'list'} onClick={() => setView('list')}>{t('tradeHistory.viewList')}</Chip>
          <Chip active={view === 'items'} onClick={() => setView('items')}>{t('tradeHistory.viewItems')}</Chip>
        </div>
        <select
          aria-label={t('tradeHistory.hubFilter')}
          value={baseId}
          onChange={(e) => setBaseId(e.target.value)}
          className="bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base max-w-[12rem]
            focus:outline-none focus:border-dark-gold/50"
        >
          <option value="">{t('trade.allHubs')}</option>
          {hubOptions.map(([id, label]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </select>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-dark-gold/15 text-dark-gold
              border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
          >
            {formOpen ? <X size={13} /> : <Plus size={13} />}
            {t('tradeHistory.addManual')}
          </button>
          <button
            type="button"
            onClick={() => downloadDealsCsv(filteredDeals, nameOf)}
            disabled={filteredDeals.length === 0}
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-dark-bg text-skin-muted
              border border-dark-border hover:text-skin-base hover:border-dark-gold/40 transition-colors
              disabled:opacity-40 disabled:pointer-events-none"
          >
            <Download size={13} />
            CSV
          </button>
          <Link
            to="/notifications"
            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-dark-bg text-skin-muted
              border border-dark-border hover:text-dark-gold hover:border-dark-gold/40 transition-colors"
          >
            <Bell size={13} />
            {t('tradeHistory.notificationsLink')}
          </Link>
        </div>
      </div>

      {/* Qo'lda kiritish formasi */}
      {formOpen && (
        <form onSubmit={submitManual} className="panel p-4 space-y-3" data-testid="manual-deal-form">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-skin-base flex items-center gap-1.5">
              <Receipt size={14} className="text-dark-gold" />
              {t('tradeHistory.manualTitle')}
            </h3>
            {previewTotal != null && (
              <span className="text-xs font-mono text-dark-gold">
                = {formatPrice(previewTotal, locale)} ₣
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <label className="text-[11px] text-skin-muted space-y-1">
              <span>{t('tradeHistory.colSide')}</span>
              <select
                value={mSide}
                onChange={(e) => setMSide(e.target.value as 'ask' | 'bid')}
                className="w-full bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-xs text-skin-base"
              >
                <option value="ask">{t('tradeHistory.sold')}</option>
                <option value="bid">{t('tradeHistory.bought')}</option>
              </select>
            </label>
            <div className="text-[11px] text-skin-muted space-y-1 lg:col-span-2">
              <label htmlFor="trade-history-item" className="block">{t('tradeHistory.colItem')}</label>
              <GameCombobox
                id="trade-history-item"
                value={mItemInput}
                onChange={setMItemInput}
                options={itemOptions}
                placeholder={t('tradeHistory.itemPlaceholder')}
                required
                inputClassName="py-1.5"
                emptyText={t('market.noMatch')}
                clearLabel={t('command.clear')}
              />
            </div>
            <label className="text-[11px] text-skin-muted space-y-1">
              <span>{t('tradeHistory.colQty')}</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={mQty}
                onChange={(e) => setMQty(e.target.value)}
                required
                className="w-full bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-xs text-skin-base font-mono"
              />
            </label>
            <label className="text-[11px] text-skin-muted space-y-1">
              <span>{t('tradeHistory.colPrice')}</span>
              <input
                type="number"
                step="any"
                min="0.01"
                value={mPrice}
                onChange={(e) => setMPrice(e.target.value)}
                required
                className="w-full bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-xs text-skin-base font-mono"
              />
            </label>
            <label className="text-[11px] text-skin-muted space-y-1">
              <span>{t('tradeHistory.colCashback')}</span>
              <input
                type="number"
                step="any"
                min="0"
                value={mCashback}
                onChange={(e) => setMCashback(e.target.value)}
                placeholder="0"
                className="w-full bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-xs text-skin-base font-mono"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="text-[11px] text-skin-muted space-y-1 w-full sm:w-52">
              <span>{t('tradeHistory.colHub')}</span>
              <select
                value={mBaseId}
                onChange={(e) => setMBaseId(e.target.value)}
                className="w-full bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-xs text-skin-base"
              >
                <option value="">—</option>
                {hubOptions.map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] text-skin-muted space-y-1 flex-1 min-w-[12rem]">
              <span>{t('tradeHistory.noteLabel')}</span>
              <input
                value={mNote}
                onChange={(e) => setMNote(e.target.value)}
                maxLength={255}
                placeholder={t('tradeHistory.notePlaceholder')}
                className="w-full bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-xs text-skin-base"
              />
            </label>
            <button
              type="submit"
              disabled={createManual.isPending}
              className="text-xs px-3 py-1.5 rounded-lg bg-dark-gold/20 text-dark-gold border border-dark-gold/40
                hover:bg-dark-gold/30 transition-colors disabled:opacity-50"
            >
              {t('tradeHistory.saveManual')}
            </button>
          </div>
        </form>
      )}

      {/* Ro'yxat yoki item bo'yicha yig'indi */}
      {query.isLoading ? (
        <div className="flex justify-center py-12"><Spinner /></div>
      ) : query.isError ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : filteredDeals.length === 0 ? (
        <div className="panel py-12 px-4 text-center space-y-1.5" data-testid="trade-history-empty">
          <p className="text-sm text-skin-muted">{t('tradeHistory.empty')}</p>
          <p className="text-xs text-skin-dark">{t('tradeHistory.emptyHint')}</p>
        </div>
      ) : view === 'list' ? (
        <div className="panel overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-dark-border text-[11px] text-skin-muted text-left">
                <th className="py-2.5 px-3 font-medium">{t('tradeHistory.colDate')}</th>
                <th className="py-2.5 px-2 font-medium">{t('tradeHistory.colSide')}</th>
                <th className="py-2.5 px-2 font-medium">{t('tradeHistory.colItem')}</th>
                <th className="py-2.5 px-2 font-medium">{t('tradeHistory.colHub')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colQty')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colPrice')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colTotal')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colCashback')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colBalance')}</th>
                <th className="py-2.5 px-2 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-border/50">
              {filteredDeals.map((r) => (
                <tr key={r.id} className="hover:bg-dark-hover/40 transition-colors" data-testid="deal-history-row">
                  <td className="py-2 px-3 whitespace-nowrap text-skin-muted font-mono text-[11px]">
                    {new Date(r.dealtAt).toLocaleString(locale, {
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="py-2 px-2 whitespace-nowrap">
                    <span
                      className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                        r.side === 'ask'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {r.side === 'ask' ? t('tradeHistory.sold') : t('tradeHistory.bought')}
                    </span>
                  </td>
                  <td className="py-2 px-2">
                    <div className="flex items-center gap-2 min-w-[9rem]">
                      <ItemImageIcon imageUrl={r.imageUrl} alt={nameOf(r)} size={20} />
                      <div className="min-w-0">
                        <Link to={marketHref(r)} className="text-skin-base hover:text-dark-gold transition-colors font-medium">
                          {nameOf(r)}
                        </Link>
                        {(r.manual || !r.exact || r.note) && (
                          <div className="text-[10px] text-skin-dark truncate max-w-[14rem]">
                            {r.manual ? t('tradeHistory.badgeManual') : !r.exact ? t('tradeHistory.badgeEstimate') : ''}
                            {r.note ? `${r.manual || !r.exact ? ' · ' : ''}${r.note}` : ''}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-2 px-2 text-skin-muted whitespace-nowrap">
                    {r.hub || (r.baseId ? `#${r.baseId.slice(-6)}` : '—')}
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap">
                    {formatQty(r.qty, r.pieces)} {r.pieces ? t('market.pcs') : t('market.kg')}
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap text-skin-muted">
                    {formatPrice(r.price, locale)} ₣
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-mono whitespace-nowrap font-medium ${
                      r.side === 'ask' ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {r.exact ? '' : '≈ '}
                    {r.side === 'ask' ? '+' : '-'}
                    {formatPrice(r.total, locale)} ₣
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap text-dark-gold">
                    {r.cashback > 0.005 ? `+${formatPrice(r.cashback, locale)} ₣` : '—'}
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap text-skin-muted">
                    {r.balance != null ? `${formatPrice(r.balance, locale)} ₣` : '—'}
                  </td>
                  <td className="py-2 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeDeal.mutate(r.id)}
                      disabled={removeDeal.isPending}
                      aria-label={t('common.delete')}
                      className="p-1 rounded text-skin-dark hover:text-red-400 transition-colors"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-dark-border text-[11px] text-skin-muted text-left">
                <th className="py-2.5 px-3 font-medium">{t('tradeHistory.colItem')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colSoldSummary')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colBoughtSummary')}</th>
                <th className="py-2.5 px-2 font-medium text-right">{t('tradeHistory.colCashback')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('tradeHistory.colNet')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dark-border/50">
              {byItem.map((it) => (
                <tr key={it.code} className="hover:bg-dark-hover/40 transition-colors" data-testid="deal-item-row">
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-2">
                      <ItemImageIcon imageUrl={it.imageUrl} alt={nameOf(it)} size={20} />
                      <Link to={marketHref({ code: it.code })} className="text-skin-base hover:text-dark-gold font-medium">
                        {nameOf(it)}
                      </Link>
                    </div>
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap">
                    {it.sellCount > 0 ? (
                      <div>
                        <div className="text-emerald-400">+{formatPrice(it.soldTotal, locale)} ₣</div>
                        <div className="text-[10px] text-skin-dark">
                          {formatQty(it.soldQty, it.pieces)} {it.pieces ? t('market.pcs') : t('market.kg')}
                          {it.avgSellPrice != null ? ` · ~${formatPrice(it.avgSellPrice, locale)} ₣` : ''}
                        </div>
                      </div>
                    ) : '—'}
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap">
                    {it.buyCount > 0 ? (
                      <div>
                        <div className="text-amber-400">-{formatPrice(it.boughtTotal, locale)} ₣</div>
                        <div className="text-[10px] text-skin-dark">
                          {formatQty(it.boughtQty, it.pieces)} {it.pieces ? t('market.pcs') : t('market.kg')}
                          {it.avgBuyPrice != null ? ` · ~${formatPrice(it.avgBuyPrice, locale)} ₣` : ''}
                        </div>
                      </div>
                    ) : '—'}
                  </td>
                  <td className="py-2 px-2 text-right font-mono whitespace-nowrap text-dark-gold">
                    {it.cashbackTotal > 0.005 ? `+${formatPrice(it.cashbackTotal, locale)} ₣` : '—'}
                  </td>
                  <td
                    className={`py-2 px-3 text-right font-mono whitespace-nowrap font-semibold ${
                      it.netTotal >= 0 ? 'text-green-400' : 'text-red-400'
                    }`}
                  >
                    {formatSigned(it.netTotal, locale)} ₣
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

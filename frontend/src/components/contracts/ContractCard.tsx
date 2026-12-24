import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Calculator, Check, CheckCheck, Coins, Loader2, Pencil, Trash2, Warehouse } from 'lucide-react'
import type { Contract, ContractRequirement } from '../../api/contracts'
import type { CraftItem } from '../../api/types'
import { useDeleteContract, useUpdateContract } from '../../hooks/useContracts'
import { useLocalizedField } from '../../hooks/useLanguage'
import { contractProgress, contractState, remainingOf, toPayload } from '../../utils/contracts'
import type { ContractEconomics } from '../../utils/contractEconomics'
import { formatMoney, formatQty } from '../../utils/decimal'
import { formatPrice, formatSigned, intlLocale } from '../../utils/market'
import { toast } from '../../utils/toast'
import DecimalInput from '../ui/DecimalInput'
import ItemImageIcon from '../ui/ItemImageIcon'
import DeadlineBadge from './DeadlineBadge'

interface Props {
  contract: Contract
  now: number
  itemOf: (id: number) => CraftItem | undefined
  colorOf: (code?: string) => string
  economics?: ContractEconomics
  hasStockData?: boolean
  hasMarketData?: boolean
  hubLabelOf?: (hubId: string) => string
  onEdit: () => void
}

/** Topshirish progressi shu vaqt jim turgandan keyin saqlanadi. */
const SAVE_DEBOUNCE_MS = 700

/**
 * Bitta kontrakt: talablar, topshirish progressi (avtomatik saqlanadi), mukofot, muddat va amallar.
 */
export default function ContractCard({
  contract,
  now,
  itemOf,
  colorOf,
  economics,
  hasStockData,
  hasMarketData,
  hubLabelOf,
  onEdit,
}: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const update = useUpdateContract()
  const remove = useDeleteContract()
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Saqlanmagan progress. null — server holati ko'rsatiladi.
  const [draft, setDraft] = useState<ContractRequirement[] | null>(null)
  const reqs = draft ?? contract.requirements

  // Debounce: oxirgi o'zgarishdan keyin bir marta saqlaymiz.
  const sentRef = useRef<ContractRequirement[] | null>(null)
  useEffect(() => {
    if (!draft) return
    const handle = setTimeout(() => {
      sentRef.current = draft
      const sent = draft
      const settle = () => setDraft((cur) => (cur === sent ? null : cur))
      // Xato bo'lsa global toast ko'rsatadi, maydonlar server holatiga qaytadi.
      update.mutate(
        { id: contract.id, payload: toPayload(contract, sent) },
        {
          onSuccess: (updated) => {
            if (updated.completed && !contract.completed) toast.success(t('contracts.completedToast'))
            settle()
          },
          onError: settle,
        },
      )
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(handle)
    // update barqaror; faqat draft o'zgarishi saqlashni boshlaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  // Sahifadan tez chiqib ketilsa, saqlanmay qolgan progressni yo'qotmaymiz.
  const latest = useRef({ draft, contract })
  latest.current = { draft, contract }
  useEffect(
    () => () => {
      const { draft: d, contract: c } = latest.current
      if (d && d !== sentRef.current) update.mutate({ id: c.id, payload: toPayload(c, d) })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const setDelivered = (itemId: number, value: number) =>
    setDraft((cur) =>
      (cur ?? contract.requirements).map((r) =>
        r.itemId === itemId ? { ...r, deliveredQuantity: Math.min(value, r.requiredQuantity) } : r,
      ),
    )

  const progress = contractProgress({ requirements: reqs })
  const state = contractState({ ...contract, completed: reqs.every((r) => remainingOf(r) === 0) }, now)
  const done = state === 'completed'
  const pct = Math.round(progress * 100)

  return (
    <div
      className={`panel p-4 space-y-3 ${
        done ? 'border-green-500/30' : state === 'expired' ? 'border-red-400/30' : ''
      }`}
    >
      {/* Sarlavha: korporatsiya, nom, loyiha, raqam | mukofot, muddat */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            {contract.corporation && (
              <span className="text-[10px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-dark-gold/15 text-dark-gold border border-dark-gold/30">
                {contract.corporation}
              </span>
            )}
            <h3 className="text-sm font-semibold text-skin-base break-words">{contract.title}</h3>
          </div>
          {(contract.project || contract.referenceCode) && (
            <p className="text-xs text-skin-muted">
              {contract.project}
              {contract.project && contract.referenceCode && ' · '}
              {contract.referenceCode && <span className="font-mono">№{contract.referenceCode}</span>}
            </p>
          )}
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1 shrink-0">
          {contract.reward !== null && (
            <span className="flex items-center gap-1 text-sm font-mono text-dark-gold" title={t('contracts.reward')}>
              <Coins size={14} /> {formatMoney(contract.reward)} ₣
            </span>
          )}
          {done ? (
            <span className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border bg-green-500/10 text-green-400 border-green-500/30">
              <CheckCheck size={12} /> {t('contracts.done')}
            </span>
          ) : (
            <DeadlineBadge deadline={contract.deadline} now={now} />
          )}
        </div>
      </div>

      {/* Umumiy progress */}
      <div className="flex items-center gap-2">
        <div
          className="flex-1 h-1.5 rounded-full bg-dark-bg overflow-hidden"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('contracts.progress')}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 ${done ? 'bg-green-500' : 'bg-dark-gold'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-[11px] font-mono text-skin-muted w-9 text-right">{pct}%</span>
      </div>

      {/* Talablar: topshirildi / kerak, qoldi */}
      <div className="space-y-1.5">
        <div className="hidden sm:grid grid-cols-[1fr_auto_5rem_2rem] gap-2 px-2 text-[10px] uppercase tracking-wider text-skin-muted">
          <span>{t('contracts.requirements')}</span>
          <span className="text-center">{t('contracts.delivered')} / {t('contracts.required')}</span>
          <span className="text-right">{t('contracts.remaining')}</span>
          <span />
        </div>
        {reqs.map((r) => {
          const it = itemOf(r.itemId)
          const name = it ? getField(it, 'name') : `#${r.itemId}`
          const left = remainingOf(r)
          const ev = !done && left > 0 ? economics?.requirements.get(r.itemId) : undefined
          const sourcesTitle = ev?.sources.length
            ? ev.sources.map((s) => `${s.baseName}: ${formatQty(s.qty)}`).join(' · ')
            : undefined
          const marketTitle = ev?.remainingHubId && hubLabelOf ? hubLabelOf(ev.remainingHubId) : undefined
          return (
            <div
              key={r.itemId}
              className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_5rem_2rem] items-center gap-x-2 gap-y-1 py-1.5 px-2 rounded-md bg-dark-bg/40"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ItemImageIcon imageUrl={it?.imageUrl} alt={name} size={22} fallbackColor={colorOf(it?.categoryCode)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {it ? (
                      <Link to={`/items/${r.itemId}`} className="text-sm text-skin-base hover:text-skin-accent truncate transition-colors">
                        {name}
                      </Link>
                    ) : (
                      <span className="text-sm text-skin-muted truncate">{name}</span>
                    )}
                    {hasMarketData && ev?.remainingCost != null && (
                      <span
                        className="shrink-0 text-[11px] font-mono text-skin-muted"
                        title={marketTitle}
                      >
                        {ev.remainingComplete ? '~' : '≥ '}
                        {formatPrice(ev.remainingCost, locale)} ₣
                      </span>
                    )}
                  </div>
                  {hasStockData && ev && ev.inStock > 0 && (
                    <span
                      title={sourcesTitle}
                      className={`inline-flex items-center gap-1 mt-0.5 text-[10px] px-1.5 py-0.5 rounded border ${
                        ev.shortfall === 0
                          ? 'bg-green-500/10 text-green-400 border-green-500/30'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      }`}
                    >
                      <Warehouse size={10} />
                      {ev.shortfall === 0
                        ? t('contracts.stockFull', { have: formatQty(ev.covered) })
                        : t('contracts.stockPartial', { have: formatQty(ev.covered), need: formatQty(ev.shortfall) })}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 justify-end">
                <DecimalInput
                  value={r.deliveredQuantity}
                  min={0}
                  max={r.requiredQuantity}
                  onChange={(v) => setDelivered(r.itemId, v)}
                  ariaLabel={`${name}: ${t('contracts.delivered')}`}
                  className="w-20"
                />
                <span className="text-xs text-skin-muted font-mono whitespace-nowrap min-w-[4.5rem]">
                  / {formatQty(r.requiredQuantity)}
                </span>
              </div>
              <span
                className={`text-sm font-mono text-right ${left === 0 ? 'text-green-400' : 'text-dark-gold'}`}
                title={t('contracts.remaining')}
              >
                {left === 0 ? <Check size={14} className="inline" /> : formatQty(left)}
              </span>
              <button
                type="button"
                onClick={() => setDelivered(r.itemId, r.requiredQuantity)}
                disabled={left === 0}
                title={t('contracts.fill')}
                aria-label={`${name}: ${t('contracts.fill')}`}
                className="justify-self-end p-1 rounded text-skin-muted hover:text-green-400 hover:bg-dark-hover disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <CheckCheck size={14} />
              </button>
            </div>
          )
        })}
      </div>

      {!done && economics && (economics.readyFromStock
        || (economics.totalCost != null && economics.totalCost > 0)
        || (hasStockData && economics.hasAnyCovered)) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs px-2.5 py-2 rounded-md bg-dark-bg/50 border border-dark-border/60">
          {economics.readyFromStock && (
            <span
              className="flex items-center gap-1 text-green-400 font-medium"
              title={economics.stockHubs.join(', ') || undefined}
            >
              <Warehouse size={13} />
              {t('contracts.readyFromStock')}
              {economics.stockHubs.length > 0 && (
                <span className="text-[11px] text-green-300/80 font-normal">
                  ({economics.stockHubs.join(', ')})
                </span>
              )}
            </span>
          )}
          {hasMarketData && economics.totalCost != null && economics.totalCost > 0 && (
            <span className="text-skin-muted">
              {t('contracts.marketCost')}:{' '}
              <b className="font-mono text-skin-base">
                {economics.totalComplete ? '' : '≥ '}
                {formatPrice(economics.totalCost, locale)} ₣
              </b>
            </span>
          )}
          {hasMarketData && economics.netProfit != null && (
            <span className={`font-mono font-medium ${economics.netProfit >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              {economics.netProfit >= 0 ? t('contracts.netProfit') : t('contracts.netLoss')}:{' '}
              {formatSigned(economics.netProfit, locale)} ₣
              {economics.profitPct != null && (
                <span className="text-[11px] opacity-85">
                  {' '}({formatSigned(economics.profitPct, locale)}%)
                </span>
              )}
            </span>
          )}
          {hasStockData && hasMarketData && !economics.readyFromStock && economics.hasAnyCovered
            && economics.missingCost != null && economics.missingCost > 0 && (
              <span className="text-amber-400/90">
                {t('contracts.missingCost')}:{' '}
                <b className="font-mono">
                  {economics.missingComplete ? '' : '≥ '}
                  {formatPrice(economics.missingCost, locale)} ₣
                </b>
              </span>
            )}
        </div>
      )}

      {contract.notes && <p className="text-xs text-skin-muted whitespace-pre-line">{contract.notes}</p>}

      {/* Amallar */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {!done && (
          <>
            <Link
              to={`/calculator?contract=${contract.id}`}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
            >
              <Calculator size={13} /> {t('contracts.calculate')}
            </Link>
            {hasStockData && economics?.hasAnyCovered && !economics.readyFromStock && (
              <Link
                to={`/calculator?contract=${contract.id}&missing=1`}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-dark-gold/30 text-dark-gold hover:bg-dark-gold/15 transition-colors"
              >
                <Warehouse size={13} /> {t('contracts.calculateMissing')}
              </Link>
            )}
          </>
        )}
        <button
          type="button"
          onClick={onEdit}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-dark-border text-skin-muted hover:text-skin-base hover:border-dark-border-hover transition-colors"
        >
          <Pencil size={13} /> {t('contracts.edit')}
        </button>
        {confirmDelete ? (
          <span className="flex items-center gap-1.5 text-xs">
            <span className="text-red-400">{t('contracts.deleteConfirm')}</span>
            <button
              type="button"
              onClick={() => remove.mutate(contract.id)}
              disabled={remove.isPending}
              className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-400 border border-red-400/40 hover:bg-red-500/25 disabled:opacity-50 transition-colors"
            >
              {t('contracts.yes')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-2.5 py-1 rounded-lg border border-dark-border text-skin-muted hover:text-skin-base transition-colors"
            >
              {t('contracts.no')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-red-400/30 text-red-400 hover:bg-red-400/10 transition-colors"
          >
            <Trash2 size={13} /> {t('contracts.delete')}
          </button>
        )}

        <span className="ml-auto text-[11px] text-skin-muted flex items-center gap-1" aria-live="polite">
          {draft || update.isPending ? (
            <>
              <Loader2 size={11} className="animate-spin" /> {t('contracts.saving')}
            </>
          ) : update.isSuccess ? (
            <span className="flex items-center gap-1 text-green-400/80">
              <Check size={11} /> {t('contracts.saved')}
            </span>
          ) : null}
        </span>
      </div>
    </div>
  )
}

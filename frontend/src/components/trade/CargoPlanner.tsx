import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Clock, Rocket } from 'lucide-react'
import ItemImageIcon from '../ui/ItemImageIcon'
import { cargoPlans, type CargoLimit, type CargoPlan } from '../../utils/cargoPlan'
import { formatKg, formatPrice, formatSigned } from '../../utils/market'
import { hubLabel, isStale, type HubBook } from '../../utils/trade'
import type { MarketItemPrice } from '../../api/market'

const CAPACITY_KEY = 'cargo.capacity'
const BUDGET_KEY = 'cargo.budget'
const DEFAULT_CAPACITY = 1000
/** Boshqa yo'nalishlardan nechtasi taklif qilinadi. */
const ALTERNATIVES = 4

/** Musbat son yoki null (bo'sh / noto'g'ri kiritilgan). Bo'shliq va vergul ham qabul qilinadi. */
export function parseAmount(s: string): number | null {
  const v = Number(s.replace(/\s/g, '').replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(v) && v > 0 ? v : null
}

const stored = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

const LIMIT_KEYS: Record<CargoLimit, string> = {
  capacity: 'cargo.limitCapacity',
  budget: 'cargo.limitBudget',
  market: 'cargo.limitMarket',
}

/**
 * Savdo sahifasida: bitta reysga nima yuklash foydaliroq — trum sig'imi va byudjet doirasida
 * (hisob: utils/cargoPlan.ts). Sahifadagi "qayerdan/qayerga" filtrlari hisobga olinadi; ular
 * tanlanmagan bo'lsa — eng foydali yo'nalish, qolganlari pastda taklif qilinadi.
 */
export default function CargoPlanner({ hubs, from, to, nameOf, onPick, locale }: {
  hubs: HubBook[]
  from: string
  to: string
  nameOf: (m: MarketItemPrice) => string
  onPick: (from: string, to: string) => void
  locale: string
}) {
  const { t } = useTranslation()
  const [capacityText, setCapacityText] = useState(() => stored(CAPACITY_KEY, String(DEFAULT_CAPACITY)))
  const [budgetText, setBudgetText] = useState(() => stored(BUDGET_KEY, ''))
  const capacity = parseAmount(capacityText)
  const budget = parseAmount(budgetText)

  useEffect(() => {
    try {
      localStorage.setItem(CAPACITY_KEY, capacityText)
      localStorage.setItem(BUDGET_KEY, budgetText)
    } catch {
      // Xususiy rejimda saqlanmasa ham ishlayveradi
    }
  }, [capacityText, budgetText])

  const plans = useMemo(
    () => (capacity == null ? [] : cargoPlans(hubs, capacity, budget, from, to)),
    [hubs, capacity, budget, from, to],
  )
  const hubById = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs])
  const plan = plans[0] ?? null
  const kg = t('market.kg')

  return (
    <section className="panel overflow-hidden" aria-labelledby="cargo-title">
      <div className="p-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="cargo-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <Rocket size={16} className="text-dark-gold" />
          {t('cargo.title')}
        </h2>
        <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
          <NumberField
            label={t('cargo.capacity')}
            unit={kg}
            value={capacityText}
            onChange={setCapacityText}
            invalid={capacity == null}
          />
          <NumberField
            label={t('cargo.budget')}
            unit="₣"
            value={budgetText}
            onChange={setBudgetText}
            placeholder={t('cargo.noLimit')}
            invalid={budgetText.trim() !== '' && budget == null}
          />
        </div>
        <p className="w-full text-[11px] text-skin-muted">{t('cargo.subtitle')}</p>
      </div>

      {capacity == null ? (
        <p className="px-4 py-4 text-xs text-amber-400">{t('cargo.badCapacity')}</p>
      ) : !plan ? (
        <p className="px-4 py-6 text-center text-xs text-skin-dark">{t('cargo.noPlan')}</p>
      ) : (
        <PlanView plan={plan} capacity={capacity} hubById={hubById} nameOf={nameOf} locale={locale} />
      )}

      {plans.length > 1 && (
        <div className="px-4 pt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-skin-muted mr-1">{t('cargo.others')}</span>
          {plans.slice(1, 1 + ALTERNATIVES).map((p) => (
            <button
              key={`${p.from}-${p.to}`}
              type="button"
              onClick={() => onPick(p.from, p.to)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-dark-border bg-dark-bg
                text-skin-muted hover:text-skin-base hover:border-dark-border-hover transition-colors"
            >
              <span className="truncate max-w-[9rem]">{hubLabel(hubById.get(p.from))}</span>
              <ArrowRight size={10} aria-hidden="true" />
              <span className="truncate max-w-[9rem]">{hubLabel(hubById.get(p.to))}</span>
              <span className="text-green-400 tabular-nums">{formatSigned(p.profit, locale)} ₣</span>
            </button>
          ))}
        </div>
      )}
      <p className="px-4 py-2 text-[11px] text-skin-dark">{t('cargo.footnote')}</p>
    </section>
  )
}

function NumberField({ label, unit, value, onChange, placeholder, invalid }: {
  label: string
  unit: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  invalid: boolean
}) {
  return (
    <label className="flex items-center gap-1.5 text-[11px] text-skin-muted">
      {label}
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={invalid}
        className={`w-28 bg-dark-bg border rounded px-2 py-1 text-xs text-skin-base text-right tabular-nums
          placeholder:text-skin-dark focus:outline-none ${invalid ? 'border-red-500/60' : 'border-dark-border focus:border-dark-gold/50'}`}
      />
      <span className="text-skin-dark">{unit}</span>
    </label>
  )
}

function PlanView({ plan, capacity, hubById, nameOf, locale }: {
  plan: CargoPlan
  capacity: number
  hubById: Map<string, HubBook>
  nameOf: (m: MarketItemPrice) => string
  locale: string
}) {
  const { t } = useTranslation()
  const kg = t('market.kg')
  const range = (a: number, b: number) =>
    Math.abs(a - b) < 1e-9 ? formatPrice(a, locale) : `${formatPrice(a, locale)}–${formatPrice(b, locale)}`
  return (
    <>
      <div className="px-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-testid="cargo-summary">
        <span className="inline-flex items-center gap-1.5 text-skin-base font-medium">
          {hubLabel(hubById.get(plan.from))}
          <ArrowRight size={12} className="text-skin-dark" aria-hidden="true" />
          {hubLabel(hubById.get(plan.to))}
          {isStale(plan.oldestAt) && (
            <span title={t('trade.staleRoute')} className="inline-flex">
              <Clock size={11} className="text-amber-400" />
            </span>
          )}
        </span>
        <span className="text-green-400 tabular-nums">{t('cargo.profit', { value: formatSigned(plan.profit, locale) })}</span>
        <span className="text-skin-muted tabular-nums">{t('cargo.invest', { value: formatPrice(plan.cost, locale) })}</span>
        <span className="text-skin-muted tabular-nums">
          {t('cargo.load', { qty: formatKg(plan.qty, locale), capacity: formatKg(capacity, locale) })}
        </span>
        <span className="text-[11px] text-skin-dark">{t(LIMIT_KEYS[plan.limitedBy])}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-dark-card">
            <tr className="text-skin-muted border-b border-dark-border">
              <th className="text-left font-normal px-3 py-2">{t('market.colItem')}</th>
              <th className="text-right font-normal px-2 py-2">{t('cargo.colQty')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('trade.buyHint')}>{t('cargo.colBuy')}</th>
              <th className="text-right font-normal px-2 py-2" title={t('trade.sellHint')}>{t('cargo.colSell')}</th>
              <th className="text-right font-normal px-2 py-2">{t('cargo.colCost')}</th>
              <th className="text-right font-normal px-3 py-2">{t('cargo.colProfit')}</th>
            </tr>
          </thead>
          <tbody>
            {plan.lines.map((l) => (
              <tr key={l.code} className="border-b border-dark-border/40 hover:bg-dark-hover">
                <td className="px-3 py-1.5">
                  <span className="flex items-center gap-2 text-skin-base">
                    <ItemImageIcon imageUrl={l.item.imageUrl} alt={nameOf(l.item)} size={20} />
                    <span className="truncate">{nameOf(l.item)}</span>
                  </span>
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{formatKg(l.qty, locale)} {kg}</td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-muted">{range(l.buyFrom, l.buyTo)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-muted">{range(l.sellFrom, l.sellTo)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{formatPrice(l.cost, locale)} ₣</td>
                <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap text-green-400">{formatSigned(l.profit, locale)} ₣</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

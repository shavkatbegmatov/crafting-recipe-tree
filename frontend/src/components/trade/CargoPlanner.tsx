import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, ArrowRight, ChevronDown, ChevronRight, Clock, Rocket, Timer, Warehouse } from 'lucide-react'
import Chip from '../ui/Chip'
import ItemImageIcon from '../ui/ItemImageIcon'
import FlightTimesEditor, { hubPairs } from './FlightTimesEditor'
import {
  cargoPlans, roundTrips, type CargoLimit, type CargoPlan, type RoundTrip, type Stocks,
} from '../../utils/cargoPlan'
import {
  flightMinutes, legMinutes, loadFlightTimes, loadStopMinutes, perHour, rankByHour, saveFlightTimes, saveStopMinutes,
  withFlight,
} from '../../utils/flightTimes'
import { formatKg, formatPrice, formatSigned, parseAmount } from '../../utils/market'
import { hubLabel, isStale, type HubBook } from '../../utils/trade'
import type { GameStorage } from '../../api/gameStorage'
import type { MarketItemPrice } from '../../api/market'

const CAPACITY_KEY = 'cargo.capacity'
const BUDGET_KEY = 'cargo.budget'
const ROUND_KEY = 'cargo.roundTrip'
/** Ombordagi yukni reysga qo'shish (sukut bo'yicha yoqilgan) */
const STOCK_KEY = 'cargo.useStorage'
/** Eng yaxshi reys soatiga foyda bo'yicha tanlanadimi */
const RANK_KEY = 'cargo.rankPerHour'
const NO_STORAGES: GameStorage[] = []
const DEFAULT_CAPACITY = 1000
/** Boshqa yo'nalishlardan nechtasi taklif qilinadi. */
const ALTERNATIVES = 4

export { parseAmount }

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
 * tanlanmagan bo'lsa — eng foydali yo'nalish, qolganlari pastda taklif qilinadi. "Туда и обратно"
 * rejimida ikki hab orasidagi ikkala reys yuki birga rejalashtiriladi. Hablarda omboringiz bo'lsa,
 * "Мой склад" bilan undagi tovarlar ham yuklanadi (foydasi joyida sotishdan ortig'i). Hablar orasidagi
 * parvoz vaqti kiritilsa, soatiga foyda ko'rsatiladi va reys shu bo'yicha tanlanishi mumkin.
 */
export default function CargoPlanner({ hubs, storages = NO_STORAGES, from, to, nameOf, onPick, locale }: {
  hubs: HubBook[]
  storages?: GameStorage[]
  from: string
  to: string
  nameOf: (m: MarketItemPrice) => string
  onPick: (from: string, to: string) => void
  locale: string
}) {
  const { t } = useTranslation()
  const [capacityText, setCapacityText] = useState(() => stored(CAPACITY_KEY, String(DEFAULT_CAPACITY)))
  const [budgetText, setBudgetText] = useState(() => stored(BUDGET_KEY, ''))
  const [round, setRound] = useState(() => stored(ROUND_KEY, '') === '1')
  const [useStock, setUseStock] = useState(() => stored(STOCK_KEY, '1') !== '0')
  const [rankHour, setRankHour] = useState(() => stored(RANK_KEY, '') === '1')
  const [times, setTimes] = useState(loadFlightTimes)
  const [stop, setStop] = useState(loadStopMinutes)
  const [showTimes, setShowTimes] = useState(false)
  const capacity = parseAmount(capacityText)
  const budget = parseAmount(budgetText)

  useEffect(() => {
    try {
      localStorage.setItem(CAPACITY_KEY, capacityText)
      localStorage.setItem(BUDGET_KEY, budgetText)
      localStorage.setItem(ROUND_KEY, round ? '1' : '')
      localStorage.setItem(STOCK_KEY, useStock ? '1' : '0')
      localStorage.setItem(RANK_KEY, rankHour ? '1' : '')
    } catch {
      // Xususiy rejimda saqlanmasa ham ishlayveradi
    }
  }, [capacityText, budgetText, round, useStock, rankHour])

  // Faqat bozori bor hablardagi omborlar: reys o'sha yerdan boshlanadi
  const hubStocks = useMemo(() => {
    const ids = new Set(hubs.map((h) => h.id))
    const out = new Map<string, GameStorage['items']>()
    for (const s of storages) {
      if (ids.has(s.baseId) && s.items.some((i) => !i.pieces && i.amountKg > 0)) out.set(s.baseId, s.items)
    }
    return out as Stocks
  }, [hubs, storages])
  const hasStock = hubStocks.size > 0
  const stocks = useStock && hasStock ? hubStocks : undefined

  const plans = useMemo(
    () => (capacity == null || round ? [] : cargoPlans(hubs, capacity, budget, from, to, stocks)),
    [hubs, capacity, budget, from, to, round, stocks],
  )
  const trips = useMemo(
    () => (capacity == null || !round ? [] : roundTrips(hubs, capacity, budget, from, to, stocks)),
    [hubs, capacity, budget, from, to, round, stocks],
  )
  const hubById = useMemo(() => new Map(hubs.map((h) => [h.id, h])), [hubs])
  const pairs = hubPairs(hubs)
  const timed = pairs.filter(([a, b]) => flightMinutes(times, a.id, b.id) != null).length
  const byHour = rankHour && timed > 0
  // Bir reys: parvoz va to'xtash; borib-qaytish — ikkitasi
  const planMinutes = (p: { from: string; to: string }) => legMinutes(times, p.from, p.to, stop)
  const tripMinutes = (p: { from: string; to: string }) => {
    const m = legMinutes(times, p.from, p.to, stop)
    return m == null ? null : 2 * m
  }
  const ranked = useMemo(
    () => (byHour ? rankByHour(plans, (p) => p.profit, planMinutes) : plans),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plans, byHour, times, stop],
  )
  const rankedTrips = useMemo(
    () => (byHour ? rankByHour(trips, (p) => p.profit, tripMinutes) : trips),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trips, byHour, times, stop],
  )
  const plan = ranked[0] ?? null
  const trip = rankedTrips[0] ?? null
  const kg = t('market.kg')
  const others: { from: string; to: string; profit: number }[] = (round ? rankedTrips : ranked).slice(1, 1 + ALTERNATIVES)
  const Arrow = round ? ArrowLeftRight : ArrowRight
  const minutesOf = round ? tripMinutes : planMinutes

  const setFlight = (a: string, b: string, minutes: number | null) => {
    setTimes((prev) => {
      const next = withFlight(prev, a, b, minutes)
      saveFlightTimes(next)
      return next
    })
  }
  const changeStop = (minutes: number) => {
    setStop(minutes)
    saveStopMinutes(minutes)
  }
  const askTime = () => setShowTimes(true)

  return (
    <section className="panel overflow-hidden" aria-labelledby="cargo-title">
      <div className="p-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id="cargo-title" className="text-sm font-semibold text-skin-base flex items-center gap-2">
          <Rocket size={16} className="text-dark-gold" />
          {t('cargo.title')}
        </h2>
        <div className="flex items-center gap-1.5">
          <Chip active={!round} onClick={() => setRound(false)}>{t('cargo.oneWay')}</Chip>
          <Chip active={round} onClick={() => setRound(true)} title={t('cargo.roundTripHint')}>
            <ArrowLeftRight size={11} className="inline mr-1 -mt-0.5" aria-hidden="true" />
            {t('cargo.roundTrip')}
          </Chip>
          {hasStock && (
            <Chip active={useStock} onClick={() => setUseStock((v) => !v)} title={t('cargo.useStorageHint')}>
              <Warehouse size={11} className="inline mr-1 -mt-0.5" aria-hidden="true" />
              {t('cargo.useStorage')}
            </Chip>
          )}
        </div>
        {timed > 0 && (
          <div className="flex items-center gap-1.5">
            <Chip active={!rankHour} onClick={() => setRankHour(false)}>{t('cargo.rankProfit')}</Chip>
            <Chip active={rankHour} onClick={() => setRankHour(true)} title={t('cargo.rankHourHint')}>{t('cargo.rankHour')}</Chip>
          </div>
        )}
        {pairs.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTimes((v) => !v)}
            aria-expanded={showTimes}
            className="inline-flex items-center gap-1 text-[11px] text-skin-muted hover:text-skin-base transition-colors"
          >
            <Timer size={12} className="text-dark-gold" aria-hidden="true" />
            {t('cargo.flightTimes')}
            <span className="tabular-nums text-skin-dark">{t('cargo.flightTimesCount', { n: timed, total: pairs.length })}</span>
            {showTimes ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
          </button>
        )}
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
        <p className="w-full text-[11px] text-skin-muted">{t(round ? 'cargo.roundSubtitle' : 'cargo.subtitle')}</p>
      </div>

      {showTimes && (
        <FlightTimesEditor hubs={hubs} times={times} onFlight={setFlight} stop={stop} onStop={changeStop} />
      )}

      {capacity == null ? (
        <p className="px-4 py-4 text-xs text-amber-400">{t('cargo.badCapacity')}</p>
      ) : round ? (
        trip
          ? (
            <RoundView
              trip={trip}
              capacity={capacity}
              time={{ minutes: tripMinutes(trip), flight: flightMinutes(times, trip.from, trip.to), stop, onAsk: askTime }}
              hubById={hubById}
              nameOf={nameOf}
              locale={locale}
            />
          )
          : <p className="px-4 py-6 text-center text-xs text-skin-dark">{t('cargo.noPlan')}</p>
      ) : !plan ? (
        <p className="px-4 py-6 text-center text-xs text-skin-dark">{t('cargo.noPlan')}</p>
      ) : (
        <PlanView
          plan={plan}
          capacity={capacity}
          time={{ minutes: planMinutes(plan), flight: flightMinutes(times, plan.from, plan.to), stop, onAsk: askTime }}
          hubById={hubById}
          nameOf={nameOf}
          locale={locale}
        />
      )}

      {others.length > 0 && (
        <div className="px-4 pt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-skin-muted mr-1">{t('cargo.others')}</span>
          {others.map((p) => {
            const rate = byHour ? perHour(p.profit, minutesOf(p)) : null
            return (
            <button
              key={`${p.from}-${p.to}`}
              type="button"
              onClick={() => onPick(p.from, p.to)}
              className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded-md border border-dark-border bg-dark-bg
                text-skin-muted hover:text-skin-base hover:border-dark-border-hover transition-colors"
            >
              <span className="truncate max-w-[9rem]">{hubLabel(hubById.get(p.from))}</span>
              <Arrow size={10} aria-hidden="true" />
              <span className="truncate max-w-[9rem]">{hubLabel(hubById.get(p.to))}</span>
              <span className="text-green-400 tabular-nums">
                {rate != null ? t('cargo.perHour', { value: formatSigned(rate, locale) }) : `${formatSigned(p.profit, locale)} ₣`}
              </span>
            </button>
            )
          })}
        </div>
      )}
      <p className="px-4 py-2 text-[11px] text-skin-dark">
        {t('cargo.footnote')}
        {round && <> {t('cargo.roundFootnote')}</>}
        {stocks && <> {t('cargo.storageFootnote')}</>}
      </p>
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

/** Reys vaqti: jami daqiqa (null — parvoz vaqti kiritilmagan), parvoz va to'xtash. */
interface TripTime {
  minutes: number | null
  flight: number | null
  stop: number
  onAsk: () => void
}

/** Soatiga foyda yoki "vaqtni kiriting" tugmasi. */
function PerHour({ profit, time, legs, locale }: { profit: number; time: TripTime; legs: 1 | 2; locale: string }) {
  const { t } = useTranslation()
  const rate = perHour(profit, time.minutes)
  if (rate == null) {
    return (
      <button
        type="button"
        onClick={time.onAsk}
        className="inline-flex items-center gap-1 text-[11px] text-skin-dark hover:text-skin-base underline decoration-dotted"
      >
        <Timer size={11} aria-hidden="true" />
        {t('cargo.noFlightTime')}
      </button>
    )
  }
  const n = (v: number) => formatKg(v, locale)
  return (
    <span
      className="inline-flex items-center gap-1 text-green-400 tabular-nums"
      title={t(legs === 2 ? 'cargo.perHourRoundHint' : 'cargo.perHourHint', { flight: n(time.flight ?? 0), stop: n(time.stop) })}
      data-testid="cargo-per-hour"
    >
      <Timer size={11} aria-hidden="true" />
      {t('cargo.perHour', { value: formatSigned(rate, locale) })}
    </span>
  )
}

/** Reys raqamlari: foyda, sarmoya, yuklama va nima to'xtatgani. */
function PlanFacts({ plan, capacity, time, locale }: { plan: CargoPlan; capacity: number; time?: TripTime; locale: string }) {
  const { t } = useTranslation()
  return (
    <>
      <span className="text-green-400 tabular-nums">{t('cargo.profit', { value: formatSigned(plan.profit, locale) })}</span>
      {time && <PerHour profit={plan.profit} time={time} legs={1} locale={locale} />}
      <span className="text-skin-muted tabular-nums">{t('cargo.invest', { value: formatPrice(plan.cost, locale) })}</span>
      {plan.ownQty > 0 && (
        <span
          className="inline-flex items-center gap-1 text-skin-muted tabular-nums"
          title={t('cargo.fromStorageHint', { value: formatPrice(plan.ownValue, locale) })}
        >
          <Warehouse size={11} className="text-dark-gold" aria-hidden="true" />
          {t('cargo.fromStorage', { qty: formatKg(plan.ownQty, locale) })}
        </span>
      )}
      <span className="text-skin-muted tabular-nums">
        {t('cargo.load', { qty: formatKg(plan.qty, locale), capacity: formatKg(capacity, locale) })}
      </span>
      <span className="text-[11px] text-skin-dark">{t(LIMIT_KEYS[plan.limitedBy])}</span>
    </>
  )
}

function StaleMark() {
  const { t } = useTranslation()
  return (
    <span title={t('trade.staleRoute')} className="inline-flex">
      <Clock size={11} className="text-amber-400" />
    </span>
  )
}

function PlanView({ plan, capacity, time, hubById, nameOf, locale }: {
  plan: CargoPlan
  capacity: number
  time: TripTime
  hubById: Map<string, HubBook>
  nameOf: (m: MarketItemPrice) => string
  locale: string
}) {
  return (
    <>
      <div className="px-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-testid="cargo-summary">
        <span className="inline-flex items-center gap-1.5 text-skin-base font-medium">
          {hubLabel(hubById.get(plan.from))}
          <ArrowRight size={12} className="text-skin-dark" aria-hidden="true" />
          {hubLabel(hubById.get(plan.to))}
          {isStale(plan.oldestAt) && <StaleMark />}
        </span>
        <PlanFacts plan={plan} capacity={capacity} time={time} locale={locale} />
      </div>
      <PlanTable plan={plan} nameOf={nameOf} locale={locale} />
    </>
  )
}

/** Borib-qaytish: umumiy foyda, keyin har reys o'z yuki bilan (foydali yuk bo'lmasa — bo'sh). */
function RoundView({ trip, capacity, time, hubById, nameOf, locale }: {
  trip: RoundTrip
  capacity: number
  time: TripTime
  hubById: Map<string, HubBook>
  nameOf: (m: MarketItemPrice) => string
  locale: string
}) {
  const { t } = useTranslation()
  const legs = [
    { key: 'out', label: t('cargo.legOut'), plan: trip.out, from: trip.from, to: trip.to },
    { key: 'back', label: t('cargo.legBack'), plan: trip.back, from: trip.to, to: trip.from },
  ]
  const stale = isStale(hubById.get(trip.from)?.capturedAt ?? null) || isStale(hubById.get(trip.to)?.capturedAt ?? null)
  return (
    <>
      <div className="px-4 pb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-testid="cargo-round-summary">
        <span className="inline-flex items-center gap-1.5 text-skin-base font-medium">
          {hubLabel(hubById.get(trip.from))}
          <ArrowLeftRight size={12} className="text-skin-dark" aria-hidden="true" />
          {hubLabel(hubById.get(trip.to))}
          {stale && <StaleMark />}
        </span>
        <span className="text-green-400 tabular-nums">{t('cargo.roundProfit', { value: formatSigned(trip.profit, locale) })}</span>
        <PerHour profit={trip.profit} time={time} legs={2} locale={locale} />
      </div>
      {legs.map((leg) => (
        <div key={leg.key} data-testid={`cargo-leg-${leg.key}`}>
          <div className="px-4 pt-2 pb-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs border-t border-dark-border/60">
            <span className="inline-flex items-center gap-1.5 text-skin-muted">
              <span className="text-skin-base font-medium">{leg.label}:</span>
              {hubLabel(hubById.get(leg.from))}
              <ArrowRight size={11} className="text-skin-dark" aria-hidden="true" />
              {hubLabel(hubById.get(leg.to))}
            </span>
            {leg.plan
              ? <PlanFacts plan={leg.plan} capacity={capacity} locale={locale} />
              : <span className="text-skin-dark">{t('cargo.legEmpty')}</span>}
          </div>
          {leg.plan && <PlanTable plan={leg.plan} nameOf={nameOf} locale={locale} />}
        </div>
      ))}
    </>
  )
}

function PlanTable({ plan, nameOf, locale }: {
  plan: CargoPlan
  nameOf: (m: MarketItemPrice) => string
  locale: string
}) {
  const { t } = useTranslation()
  const kg = t('market.kg')
  const range = (a: number, b: number) =>
    Math.abs(a - b) < 1e-9 ? formatPrice(a, locale) : `${formatPrice(a, locale)}–${formatPrice(b, locale)}`
  return (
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
            <tr key={`${l.code}${l.own ? '#own' : ''}`} className="border-b border-dark-border/40 hover:bg-dark-hover">
              <td className="px-3 py-1.5">
                <span className="flex items-center gap-2 text-skin-base">
                  <ItemImageIcon imageUrl={l.item.imageUrl} alt={nameOf(l.item)} size={20} />
                  <span className="truncate">{nameOf(l.item)}</span>
                  {l.own && (
                    <span
                      className="shrink-0 inline-flex items-center gap-0.5 px-1 rounded text-[10px] bg-dark-gold/10 text-dark-gold"
                      title={t('cargo.ownHint')}
                    >
                      <Warehouse size={9} aria-hidden="true" />
                      {t('cargo.ownTag')}
                    </span>
                  )}
                </span>
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{formatKg(l.qty, locale)} {kg}</td>
              <td
                className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-muted"
                title={l.own ? t('cargo.ownBuyHint') : undefined}
              >
                {l.own && l.buyTo < 1e-9 ? '—' : range(l.buyFrom, l.buyTo)}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap text-skin-muted">{range(l.sellFrom, l.sellTo)}</td>
              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                {l.own ? <span className="text-skin-dark">—</span> : <>{formatPrice(l.cost, locale)} ₣</>}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums whitespace-nowrap text-green-400">{formatSigned(l.profit, locale)} ₣</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

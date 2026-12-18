import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight } from 'lucide-react'
import { flightMinutes, type FlightTimes } from '../../utils/flightTimes'
import { parseAmount } from '../../utils/market'
import { hubLabel, type HubBook } from '../../utils/trade'

/** Hablar juftlari: har biri bir marta. */
export function hubPairs(hubs: readonly HubBook[]): [HubBook, HubBook][] {
  const out: [HubBook, HubBook][] = []
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) out.push([hubs[i], hubs[j]])
  }
  return out
}

/**
 * "Рейс" panelida: hablar orasidagi parvoz vaqti va habdagi to'xtash (daqiqa) — soatiga foyda
 * uchun. Bo'sh qoldirilgan juftlik vaqti o'chiriladi.
 */
export default function FlightTimesEditor({ hubs, times, onFlight, stop, onStop }: {
  hubs: HubBook[]
  times: FlightTimes
  onFlight: (a: string, b: string, minutes: number | null) => void
  stop: number
  onStop: (minutes: number) => void
}) {
  const { t } = useTranslation()
  const unit = t('cargo.min')
  return (
    <div className="px-4 pb-3 space-y-2" data-testid="flight-times">
      <p className="text-[11px] text-skin-muted">{t('cargo.flightTimesHint')}</p>
      <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
        {hubPairs(hubs).map(([a, b]) => {
          const label = `${hubLabel(a)} ⇄ ${hubLabel(b)}`
          return (
            <label key={`${a.id}|${b.id}`} className="flex items-center gap-2 text-[11px] text-skin-muted min-w-0">
              <span className="flex-1 min-w-0 inline-flex items-center gap-1" title={label}>
                <span className="truncate">{hubLabel(a)}</span>
                <ArrowLeftRight size={10} className="shrink-0 text-skin-dark" aria-hidden="true" />
                <span className="truncate">{hubLabel(b)}</span>
              </span>
              <MinutesInput
                label={label}
                value={flightMinutes(times, a.id, b.id)}
                onCommit={(v) => onFlight(a.id, b.id, v)}
              />
              <span className="text-skin-dark">{unit}</span>
            </label>
          )
        })}
      </div>
      <label className="flex items-center gap-2 text-[11px] text-skin-muted" title={t('cargo.stopHint')}>
        {t('cargo.stopMinutes')}
        <MinutesInput label={t('cargo.stopMinutes')} value={stop || null} onCommit={(v) => onStop(v ?? 0)} />
        <span className="text-skin-dark">{unit}</span>
      </label>
    </div>
  )
}

/** Daqiqa maydoni: yozilayotgan matn saqlanadi, to'g'ri son yoki bo'sh bo'lsa — qabul qilinadi. */
function MinutesInput({ label, value, onCommit }: {
  label: string
  value: number | null
  onCommit: (minutes: number | null) => void
}) {
  const [text, setText] = useState(() => (value == null ? '' : String(value)))
  const empty = text.trim() === ''
  const invalid = !empty && parseAmount(text) == null
  return (
    <input
      inputMode="decimal"
      value={text}
      aria-label={label}
      aria-invalid={invalid}
      onChange={(e) => {
        const v = e.target.value
        setText(v)
        if (v.trim() === '') onCommit(null)
        else {
          const n = parseAmount(v)
          if (n != null) onCommit(n)
        }
      }}
      className={`w-14 shrink-0 bg-dark-bg border rounded px-1.5 py-0.5 text-xs text-skin-base text-right tabular-nums
        focus:outline-none ${invalid ? 'border-red-500/60' : 'border-dark-border focus:border-dark-gold/50'}`}
    />
  )
}

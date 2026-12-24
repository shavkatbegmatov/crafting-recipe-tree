import { useTranslation } from 'react-i18next'
import { CalendarClock, Flag, Zap } from 'lucide-react'
import type { GameContracts } from '../../api/gameContracts'
import { bonusReady, companyRows, seasonPhase } from '../../utils/gameContracts'
import { formatPrice, intlLocale } from '../../utils/market'
import { useDurationText } from './useDurationText'

interface Props {
  data: GameContracts
  now: number
}

/** Mavsum: qolgan vaqt, smena bonusi va kompaniyalar ta'siri (jami va o'z hissangiz). */
export default function GameSeason({ data, now }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const durationText = useDurationText()
  const season = seasonPhase(data, now)
  const rows = companyRows(data.companies)
  const { bonus } = data
  const ready = bonusReady(bonus, now)
  const showBonus = bonus.coef > 1 && (ready || bonus.readyAt != null)
  if (!season && !showBonus && rows.length === 0) return null

  return (
    <section className="panel p-3.5 space-y-3" aria-label={t('contracts.game.season')}>
      {(season || showBonus) && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
          {season && (
            <span className="flex items-center gap-1.5 text-skin-muted" title={t('contracts.game.seasonHint')}>
              <CalendarClock size={13} className="text-dark-gold shrink-0" />
              {t(`contracts.game.seasonPhase.${season.phase}`, {
                time: season.until ? durationText(Date.parse(season.until) - now) : '',
              })}
            </span>
          )}
          {showBonus && (
            <span
              className={`flex items-center gap-1.5 ${ready ? 'text-green-400' : 'text-skin-muted'}`}
              title={t('contracts.game.bonusHint', { coef: bonus.coef })}
            >
              <Zap size={13} className="shrink-0" />
              {ready
                ? t('contracts.game.bonusReady', { coef: bonus.coef })
                : t('contracts.game.bonusIn', { coef: bonus.coef, time: durationText(Date.parse(bonus.readyAt!) - now) })}
            </span>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <div className="space-y-2">
          <h3 className="flex items-center gap-1.5 text-xs font-medium text-skin-base" title={t('contracts.game.influenceHint')}>
            <Flag size={13} className="text-dark-gold" /> {t('contracts.game.influence')}
          </h3>
          {rows.map((c, i) => {
            const pct = Math.round(c.share * 1000) / 10
            return (
              <div key={c.code} className="space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                  <span className={i === 0 ? 'text-skin-base font-medium' : 'text-skin-muted'}>{c.code}</span>
                  <span className="font-mono text-skin-muted">
                    {pct.toLocaleString(locale)}% · {formatPrice(c.total, locale)} ₣
                    {c.mine > 0 && (
                      <span className="text-dark-gold"> · {t('contracts.game.mine', { sum: formatPrice(c.mine, locale) })}</span>
                    )}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-dark-bg overflow-hidden" aria-hidden="true">
                  <div className={`h-full rounded-full ${i === 0 ? 'bg-dark-gold' : 'bg-dark-gold/40'}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

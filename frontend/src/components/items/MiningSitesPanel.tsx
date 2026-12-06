import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { MapPin, Pickaxe } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { miningSites, satelliteName } from '../../utils/mapSatellites'
import SatelliteBadges from '../map/SatelliteBadges'

/**
 * Item sahifasida: mineral qaysi yo'ldoshlarda qazib olinadi (o'yindagi global xarita ma'lumoti) —
 * ko'p uchraydigan joylari birinchi, PvP va qazish koeffitsienti bilan. Xarita faqat kirganlarga ochiq,
 * shuning uchun yo'ldoshga havola ham faqat ularga.
 */
export default function MiningSitesPanel({ gameCode }: { gameCode: string | null | undefined }) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const sites = useMemo(() => miningSites(gameCode), [gameCode])

  if (sites.length === 0) return null

  return (
    <section className="panel p-5" aria-labelledby="mining-sites-title">
      <h2 id="mining-sites-title" className="text-sm font-semibold text-skin-base flex items-center gap-2 mb-1">
        <Pickaxe size={16} className="text-skin-muted" />
        {t('mining.title')}
      </h2>
      <p className="text-[11px] text-skin-muted mb-3">{t('mining.subtitle')}</p>
      <ul className="flex flex-wrap gap-2">
        {sites.map(({ satellite: s, rare }) => {
          const body = (
            <>
              <span className="text-skin-base">{satelliteName(s, i18n.language)}</span>
              <span
                className={`text-[10px] leading-none px-1 py-0.5 rounded border ${
                  rare
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                    : 'bg-green-500/10 text-green-300 border-green-500/30'
                }`}
              >
                {t(rare ? 'mining.rare' : 'mining.common')}
              </span>
              <SatelliteBadges satellite={s} />
            </>
          )
          const box = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dark-border bg-dark-bg/50 text-xs'
          return (
            <li key={`${s.id}-${rare}`}>
              {user ? (
                <Link
                  to={`/map?sat=${s.id}`}
                  title={t('mining.openMap')}
                  className={`${box} hover:border-dark-gold/40 transition-colors`}
                >
                  <MapPin size={12} className="text-dark-gold/80 shrink-0" />
                  {body}
                </Link>
              ) : (
                <span className={box}>{body}</span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

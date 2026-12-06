import { useTranslation } from 'react-i18next'
import type { Satellite } from '../../utils/mapSatellites'

/** Yo'ldosh belgilari: PvP (qizil) va jins qazish koeffitsienti (oltin). Xaritada ham ishlatiladi. */
export default function SatelliteBadges({ satellite: s }: { satellite: Satellite }) {
  const { t } = useTranslation()
  return (
    <>
      {s.pvp && (
        <span
          title={t('mining.pvpHint')}
          className="shrink-0 text-[10px] leading-none px-1 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30"
        >
          PvP
        </span>
      )}
      {s.rockMining > 1 && (
        <span
          title={t('mining.rockMiningHint', { n: s.rockMining })}
          className="shrink-0 text-[10px] leading-none px-1 py-0.5 rounded bg-dark-gold/15 text-dark-gold border border-dark-gold/30"
        >
          ×{s.rockMining}
        </span>
      )}
    </>
  )
}

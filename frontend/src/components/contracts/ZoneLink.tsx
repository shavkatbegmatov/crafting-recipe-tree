import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import type { GameZone } from '../../api/gameContracts'
import { zoneLink } from '../../utils/gameContracts'
import { intlLocale } from '../../utils/market'
import { satelliteAtCell, satelliteName } from '../../utils/mapSatellites'

/** Topshirish zonasi: yo'ldosh va joyi, bosilsa — xaritada. */
export default function ZoneLink({ zone, className }: { zone: GameZone; className: string }) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const sat = satelliteAtCell(zone.x, zone.y)
  return (
    <Link to={zoneLink(zone)} className={className} title={t('contracts.game.zoneHint')}>
      <MapPin size={13} className="shrink-0" />
      <span>
        {sat ? satelliteName(sat, i18n.language) : t('contracts.game.zone')}{' '}
        <span className="font-mono">{zone.x.toLocaleString(locale)} : {zone.y.toLocaleString(locale)}</span>
      </span>
    </Link>
  )
}

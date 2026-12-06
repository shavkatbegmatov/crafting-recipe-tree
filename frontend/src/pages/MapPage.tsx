import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, LocateFixed, LogIn, Map as MapIcon, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useContentWidth } from '../hooks/useContentWidth'
import { useGoBack } from '../hooks/useGoBack'
import { useMapOverview } from '../hooks/useMap'
import GameMapCanvas from '../components/map/GameMapCanvas'
import Spinner from '../components/ui/Spinner'
import { CELL_GROUPS, CHUNK, SPACE_COLOR, codesMask, isSpace, rgbCss } from '../utils/mapCells'
import type { MapMode } from '../utils/mapCells'
import { mapClusters, parseView } from '../utils/mapView'
import type { ChunkBounds, MapView } from '../utils/mapView'
import { intlLocale, relativeTime } from '../utils/market'

/**
 * O'yin xaritasi: recorder o'yin trafigidan yig'gan chunk'lar. Ko'rinish (x, y, z), rejim va
 * ajratilgan jinslar URL'da — havolani boshqalarga yuborsa, xuddi shu joy ochiladi.
 */
export default function MapPage() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const contentWidth = useContentWidth()
  const goBack = useGoBack()
  const [params, setParams] = useSearchParams()
  const overview = useMapOverview(!!user)

  const mode: MapMode = params.get('mode') === 'explored' ? 'explored' : 'geology'
  const hlParam = params.get('hl') ?? ''
  const highlight = useMemo(
    () => new Set(hlParam.split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0)),
    [hlParam],
  )
  // faqat birinchi ochilishda — keyin ko'rinishni kanvas o'zi boshqaradi
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const initialView = useMemo(() => parseView(params.get('x'), params.get('y'), params.get('z')), [])
  const [focus, setFocus] = useState<{ bounds: ChunkBounds; seq: number } | null>(null)
  const flyTo = (bounds: ChunkBounds) => setFocus((f) => ({ bounds, seq: (f?.seq ?? 0) + 1 }))

  const onViewChange = useCallback((v: MapView) => {
    setParams((p) => {
      p.set('x', String(Math.round(v.x)))
      p.set('y', String(Math.round(v.y)))
      p.set('z', String(Number(v.s.toPrecision(3))))
      return p
    }, { replace: true })
  }, [setParams])

  const setMode = (m: MapMode) => setParams((p) => {
    if (m === 'geology') p.delete('mode')
    else p.set('mode', m)
    return p
  }, { replace: true })

  const toggleGroup = (codes: number[]) => setParams((p) => {
    const next = new Set(highlight)
    const on = codes.every((c) => next.has(c))
    for (const c of codes) {
      if (on) next.delete(c)
      else next.add(c)
    }
    if (next.size) p.set('hl', [...next].sort((a, b) => a - b).join(','))
    else p.delete('hl')
    return p
  }, { replace: true })

  const clearHighlight = () => setParams((p) => {
    p.delete('hl')
    return p
  }, { replace: true })

  const data = overview.data
  const stats = useMemo(() => {
    if (!data) return null
    const counts = new Map<string, number>()
    let landChunks = 0
    let exploredSum = 0
    for (const c of data.chunks) {
      for (const g of CELL_GROUPS) {
        if (c[4] & codesMask(g.codes)) counts.set(g.key, (counts.get(g.key) ?? 0) + 1)
      }
      if (!isSpace(c[2])) {
        landChunks++
        exploredSum += c[3]
      }
    }
    return {
      counts,
      explored: landChunks ? Math.round(exploredSum / landChunks) : 0,
      clusters: mapClusters(data.chunks),
    }
  }, [data])

  if (!user) {
    return (
      <div className={`${contentWidth} text-center py-16`}>
        <MapIcon size={32} className="mx-auto text-skin-dark mb-3" />
        <p className="text-sm text-skin-muted mb-4">{t('map.loginRequired')}</p>
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg
            bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 transition-colors"
        >
          <LogIn size={13} /> {t('auth.login')}
        </Link>
      </div>
    )
  }

  const legend = stats ? CELL_GROUPS.filter((g) => stats.counts.has(g.key)) : []

  return (
    <div className={`space-y-4 ${contentWidth}`}>
      <button
        type="button"
        onClick={goBack}
        className="text-skin-muted hover:text-skin-base text-sm flex items-center gap-1 transition-colors"
      >
        <ArrowLeft size={14} /> {t('common.back')}
      </button>

      <div>
        <h1 className="text-xl font-display tracking-wide text-skin-base flex items-center gap-2">
          <MapIcon size={18} className="text-dark-gold" />
          {t('map.title')}
        </h1>
        <p className="text-xs text-skin-muted mt-1">{t('map.subtitle')}</p>
      </div>

      {overview.isLoading ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : overview.isError || !data || !stats ? (
        <div className="panel py-10 text-center text-sm text-red-400">{t('common.loadFailed')}</div>
      ) : data.chunks.length === 0 ? (
        <div className="panel py-12 text-center text-sm text-skin-dark">{t('map.noData')}</div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-1.5">
              {(['geology', 'explored'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  title={t(m === 'geology' ? 'map.modeGeologyHint' : 'map.modeExploredHint')}
                  className={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
                    mode === m
                      ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                      : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border hover:border-dark-border-hover'
                  }`}
                >
                  {t(m === 'geology' ? 'map.modeGeology' : 'map.modeExplored')}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-skin-muted">
              <span>{t('map.chunks', { count: data.chunks.length })}</span>
              <span>{t('map.exploredPct', { pct: stats.explored })}</span>
              {data.updatedAt && (
                <span title={new Date(data.updatedAt).toLocaleString(intlLocale(i18n.language))}>
                  {t('map.updated', { time: relativeTime(data.updatedAt, intlLocale(i18n.language)) })}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1 min-w-0">
              <GameMapCanvas
                overview={data}
                mode={mode}
                highlight={highlight}
                initialView={initialView}
                home={stats.clusters[0] ?? null}
                focus={focus}
                onViewChange={onViewChange}
              />
            </div>

            <aside className="panel p-3 lg:w-60 shrink-0 self-start space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-skin-base">{t('map.legend')}</h2>
                {highlight.size > 0 && (
                  <button
                    type="button"
                    onClick={clearHighlight}
                    className="text-[11px] text-skin-muted hover:text-dark-gold flex items-center gap-0.5 transition-colors"
                  >
                    <X size={11} /> {t('map.clear')}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-skin-dark">{t('map.legendHint')}</p>
              <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-0.5">
                {legend.map((g) => {
                  const active = g.codes.every((c) => highlight.has(c))
                  return (
                    <li key={g.key}>
                      <button
                        type="button"
                        onClick={() => toggleGroup(g.codes)}
                        aria-pressed={active}
                        className={`w-full flex items-center gap-2 text-left text-xs px-1.5 py-1 rounded-md border
                          transition-colors ${
                          active
                            ? 'border-dark-gold/40 bg-dark-gold/10 text-skin-base'
                            : 'border-transparent text-skin-muted hover:text-skin-base hover:bg-dark-hover/60'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-sm shrink-0 ring-1 ring-black/40"
                          style={{ backgroundColor: rgbCss(g.color) }}
                        />
                        <span className="flex-1 truncate" title={t(`map.cell.${g.key}`)}>{t(`map.cell.${g.key}`)}</span>
                        <span className="text-[10px] text-skin-dark tabular-nums" title={t('map.chunkCountTitle')}>
                          {stats.counts.get(g.key)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {stats.clusters.length > 1 && (
                <div className="pt-2 border-t border-dark-border space-y-1">
                  <h2 className="text-xs font-semibold text-skin-base">{t('map.regions')}</h2>
                  <ul className="flex flex-wrap lg:flex-col gap-0.5">
                    {stats.clusters.map((c, i) => (
                      <li key={`${c.x0},${c.y0}`}>
                        <button
                          type="button"
                          onClick={() => flyTo(c)}
                          title={`X ${Math.round(((c.x0 + c.x1 + 1) / 2) * CHUNK)} · Y ${
                            Math.round(((c.y0 + c.y1 + 1) / 2) * CHUNK)}`}
                          className="w-full flex items-center gap-2 text-left text-xs px-1.5 py-1 rounded-md
                            text-skin-muted hover:text-skin-base hover:bg-dark-hover/60 transition-colors"
                        >
                          <LocateFixed size={12} className="shrink-0 text-dark-gold/80" />
                          <span className="flex-1">{t('map.region', { n: i + 1 })}</span>
                          <span className="text-[10px] text-skin-dark tabular-nums">{c.count}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex items-center gap-2 text-[11px] text-skin-dark pt-1 border-t border-dark-border">
                <span className="w-3 h-3 rounded-sm shrink-0 ring-1 ring-black/40"
                  style={{ backgroundColor: rgbCss(SPACE_COLOR) }} />
                {t('map.cell.space')}
              </div>
              <p className="text-[11px] text-skin-dark">{t('map.controlsHint')}</p>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

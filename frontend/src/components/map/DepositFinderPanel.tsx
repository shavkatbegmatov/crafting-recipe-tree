import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight, Compass, Copy, Crosshair, X } from 'lucide-react'
import type { MapOverview, MiningProfile } from '../../api/map'
import { useOreBlocks } from '../../hooks/useMap'
import { isBotLive, formatCoord } from '../../utils/mapBots'
import { codesMask, nearColor, rgbCss, type CellGroup } from '../../utils/mapCells'
import { rockDepositInfoByKey } from '../../utils/mapDepositInfo'
import {
  COMPASS_ARROW, ROCK_GROUPS, findDeposits, type DepositCluster, type DepositSort,
} from '../../utils/mapDeposits'
import {
  SATELLITES, satelliteAt, satelliteAtCell, satelliteBounds, satelliteName, type Satellite,
} from '../../utils/mapSatellites'
import type { TileShape } from '../../utils/mapTiling'
import { formatPrice, humanizeCode } from '../../utils/market'
import { rankedBlocks } from '../../utils/miningBreakdown'
import type { SaleRevenue } from '../../utils/miningValue'
import { BLOCK_ORES, toOreBlocks, type BlockOre, type OreBlock } from '../../utils/oreBlocks'
import { toast } from '../../utils/toast'
import type { CanvasBot } from './GameMapCanvas'
import OreBlockList from './OreBlockList'

const STORAGE_OPEN = 'map.depositsOpen'
const INITIAL_VISIBLE = 8
const MAX_RESULTS = 15
/** «Выгоднее копать» — shuncha eng qimmat blok. */
const TOP_BLOCKS = 6

interface Props {
  chunks: MapOverview['chunks']
  bots: readonly CanvasBot[]
  followedBotId: string | null
  highlight: ReadonlySet<number>
  selectedTargetId: string | null
  lang: string
  locale: string
  /** Mineral nomi sayt tilida (katalogdan); berilmasa — o'yin kodidan. */
  itemName?: (code: string) => string
  onSelectDeposit: (deposit: DepositCluster, rockGroup: CellGroup, originBot: CanvasBot | null) => void
  onClearTarget: () => void
  onSelectBlock?: (block: OreBlock, ore: BlockOre, rockGroup: CellGroup, originBot: CanvasBot | null) => void
  /** Topilgan bloklar — xaritada belgilash uchun; qidiruv yopilsa `null`. */
  onBlocks?: (blocks: readonly OreBlock[] | null) => void
  /** Qazish ko'paytmalari va bozor narxi (₣/kg) — qaysi blokni qazish foydaliroq. */
  miningProfile?: MiningProfile
  sale?: SaleRevenue
}

function readOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_OPEN) !== '0'
  } catch {
    return true
  }
}

/**
 * Xarita ostidagi "Eng yaqin boy kon" paneli: tanlangan bot (yoki butun xarita) yaqinidagi
 * qazilmagan ruda tomirlarini topadi, masofa/yo'nalish bilan ko'rsatadi va xaritaga olib boradi.
 * Ruda (yoki blok turi) tanlansa — shu ruda chiqadigan butun bloklarning aniq joylari.
 */
export default function DepositFinderPanel({
  chunks,
  bots,
  followedBotId,
  highlight,
  selectedTargetId,
  lang,
  locale,
  itemName = humanizeCode,
  onSelectDeposit,
  onClearTarget,
  onSelectBlock,
  onBlocks,
  miningProfile,
  sale,
}: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(readOpen)

  const presentGroups = useMemo(() => {
    const out = ROCK_GROUPS.filter((g) => {
      const m = codesMask(g.codes)
      return chunks.some((c) => g.codes.includes(c[2]) || (c[4] & m) !== 0)
    })
    return out.length > 0 ? out : ROCK_GROUPS
  }, [chunks])

  const defaultRockKey = useMemo(() => {
    if (presentGroups.some((g) => g.key === 'denseOre')) return 'denseOre'
    const hlGroup = presentGroups.find((g) => g.codes.some((c) => highlight.has(c)))
    return hlGroup?.key ?? presentGroups[0].key
  }, [presentGroups, highlight])

  const [rockKey, setRockKey] = useState<string>(defaultRockKey)
  const rockTouchedRef = useRef(false)
  useEffect(() => {
    if (!rockTouchedRef.current || !presentGroups.some((g) => g.key === rockKey)) {
      setRockKey(defaultRockKey)
    }
  }, [defaultRockKey, presentGroups, rockKey])

  const rockGroup = useMemo(
    () => presentGroups.find((g) => g.key === rockKey) ?? presentGroups[0],
    [presentGroups, rockKey],
  )

  const botsWithPos = useMemo(() => bots.filter((b) => b.pos != null), [bots])
  const defaultBotId = useMemo(() => {
    if (followedBotId && botsWithPos.some((b) => b.id === followedBotId)) return followedBotId
    const now = Date.now()
    return botsWithPos.find((b) => isBotLive(b.lastSeenAt, now))?.id ?? botsWithPos[0]?.id ?? ''
  }, [botsWithPos, followedBotId])

  const [botId, setBotId] = useState<string>(defaultBotId)
  const botTouchedRef = useRef(false)
  useEffect(() => {
    if (!botTouchedRef.current || (botId && !botsWithPos.some((b) => b.id === botId))) {
      setBotId(defaultBotId)
    }
  }, [defaultBotId, botsWithPos, botId])

  const originBot = useMemo(
    () => (botId ? botsWithPos.find((b) => b.id === botId) ?? null : null),
    [botId, botsWithPos],
  )
  const botSat = useMemo(
    () => (originBot?.pos ? satelliteAtCell(originBot.pos[0], originBot.pos[1]) : null),
    [originBot],
  )

  const exploredSatellites = useMemo(() => {
    const seen = new Set<string>()
    for (const c of chunks) {
      const s = satelliteAt(c[0], c[1])
      if (s) seen.add(s.id)
    }
    return SATELLITES.filter((s) => seen.has(s.id))
  }, [chunks])

  const [scope, setScope] = useState<string>(() => (botSat ? 'bot' : 'all'))
  const scopeTouchedRef = useRef(false)
  useEffect(() => {
    if (!scopeTouchedRef.current) {
      setScope(botSat ? 'bot' : 'all')
    } else if (scope === 'bot' && !botSat) {
      setScope('all')
    }
  }, [botSat, scope])

  // Aniq blok qidiruvi: tanlangan jinsning shu shakldagi bloklari
  const [shape, setShape] = useState<TileShape | null>(null)
  const ore = BLOCK_ORES.find((o) => o.rockKey === rockGroup.key && o.shape === shape) ?? null
  const oreOptions = useMemo(
    () => BLOCK_ORES.filter((o) => presentGroups.some((g) => g.key === o.rockKey))
      .map((o) => ({ ...o, name: itemName(o.oreCode) }))
      .sort((a, b) => a.name.localeCompare(b.name, locale)),
    [presentGroups, itemName, locale],
  )
  const pickRock = (key: string) => {
    rockTouchedRef.current = true
    setRockKey(key)
    setShape(null)
  }
  const pickOre = (code: string) => {
    const o = BLOCK_ORES.find((e) => e.oreCode === code)
    if (o) pickRock(o.rockKey)
    setShape(o?.shape ?? null)
  }

  const [unminedOnly, setUnminedOnly] = useState(true)
  const [largeOnly, setLargeOnly] = useState(false)
  const [sort, setSort] = useState<DepositSort>('nearest')
  const [showAll, setShowAll] = useState(false)

  const effectiveSatId: string | null = scope === 'all' ? null : scope === 'bot' ? (botSat?.id ?? null) : scope

  const result = useMemo(
    () => findDeposits(chunks, {
      rockCodes: rockGroup.codes,
      satelliteId: effectiveSatId,
      unminedOnly,
      minChunks: largeOnly ? 3 : 1,
      origin: originBot?.pos ?? null,
      sort: originBot?.pos ? sort : 'richest',
      limit: MAX_RESULTS,
    }),
    [chunks, rockGroup, effectiveSatId, unminedOnly, largeOnly, originBot, sort],
  )

  const blockArea = useMemo(() => {
    const s = SATELLITES.find((e) => e.id === effectiveSatId)
    return s ? satelliteBounds(s) : null
  }, [effectiveSatId])
  // bot joyi massivi har yangilanishda yangi — bloklar ro'yxati faqat joy o'zgarsa qayta hisoblansin
  const [ox, oy] = originBot?.pos ?? [null, null]
  const originPos = useMemo<[number, number] | null>(() => (ox == null || oy == null ? null : [ox, oy]), [ox, oy])
  const blocksQuery = useOreBlocks(open && ore
    ? { rock: ore.rockCode, shape: ore.shape, origin: originPos ?? [0, 0], area: blockArea }
    : null)
  const blocks = useMemo(() => toOreBlocks(blocksQuery.data, originPos), [blocksQuery.data, originPos])
  const blocksShown = open && ore != null
  useEffect(() => {
    onBlocks?.(blocksShown ? blocks : null)
  }, [onBlocks, blocksShown, blocks])
  useEffect(() => () => onBlocks?.(null), [onBlocks])

  // Tanlangan hududda uchraydigan jinslarning eng qimmat bloklari — shu botning modullari va ko'nikmalarim bilan
  const topBlocks = useMemo(() => {
    if (!sale) return []
    const sat = SATELLITES.find((e) => e.id === effectiveSatId)
    let mask = 0
    for (const c of chunks) if (!sat || satelliteAt(c[0], c[1]) === sat) mask |= c[4]
    const mining = miningProfile?.capturedAt ? {
      skills: miningProfile.skills,
      bot: miningProfile.bots.find((b) => b.id === originBot?.id) ?? null,
      region: sat?.rockMining ?? 1,
    } : null
    return rankedBlocks(sale, mining)
      .filter(({ ore: o }) => (mask & codesMask([o.rockCode])) !== 0)
      .slice(0, TOP_BLOCKS)
  }, [chunks, effectiveSatId, miningProfile, originBot?.id, sale])

  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev
      try {
        localStorage.setItem(STORAGE_OPEN, next ? '1' : '0')
      } catch {
        // storage mavjud bo'lmasa e'tiborsiz
      }
      return next
    })
  }

  const copyCoords = async (pos: readonly [number, number]) => {
    const text = `${pos[0]}, ${pos[1]}`
    try {
      await navigator.clipboard?.writeText(text)
      toast.success(t('map.deposits.copiedCoords', { coords: formatCoord(pos[0], pos[1]) }))
    } catch {
      toast.info(text)
    }
  }

  const visible = showAll ? result.deposits : result.deposits.slice(0, INITIAL_VISIBLE)
  const satLabel = (s: Satellite) => satelliteName(s, lang)
  const rockInfo = rockDepositInfoByKey(rockGroup.key)

  return (
    <section className="panel p-4 space-y-3" aria-labelledby="map-deposits-title" data-testid="deposit-finder">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className="flex items-center gap-2 text-left text-sm font-semibold text-skin-base hover:text-dark-gold transition-colors"
        >
          {open ? <ChevronDown size={15} className="text-dark-gold" /> : <ChevronRight size={15} className="text-dark-gold" />}
          <Compass size={16} className="text-dark-gold" />
          <span id="map-deposits-title">{t('map.deposits.title')}</span>
          {!blocksShown && result.deposits.length > 0 && (
            <span className="text-[11px] font-mono font-normal text-skin-muted">({result.deposits.length})</span>
          )}
        </button>

        <div className="flex items-center gap-2">
          {selectedTargetId && (
            <button
              type="button"
              onClick={onClearTarget}
              className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md border border-dark-border
                text-skin-muted hover:text-dark-gold hover:border-dark-border-hover transition-colors"
            >
              <X size={11} /> {t('map.deposits.clearTarget')}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="space-y-3">
          <p className="text-[11px] text-skin-dark">{t('map.deposits.subtitle')}</p>

          {/* Boshqaruvlar: jins, bot, hudud, filtrlar, tartib */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5 text-skin-muted">
              <span
                className="w-3 h-3 rounded-sm shrink-0 ring-1 ring-white/25"
                style={{ backgroundColor: rgbCss(nearColor(rockGroup)) }}
                aria-hidden="true"
              />
              <span className="sr-only">{t('map.deposits.rock')}</span>
              <select
                aria-label={t('map.deposits.rock')}
                value={rockGroup.key}
                onChange={(e) => pickRock(e.target.value)}
                className="bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base
                  focus:outline-none focus:border-dark-gold/50"
              >
                {presentGroups.map((g) => (
                  <option key={g.key} value={g.key}>{t(`map.cell.${g.key}`)}</option>
                ))}
              </select>
            </label>

            {oreOptions.length > 0 && (
              <label className="flex items-center gap-1.5 text-skin-muted">
                <span>{t('map.deposits.ore')}:</span>
                <select
                  aria-label={t('map.deposits.ore')}
                  value={ore?.oreCode ?? ''}
                  onChange={(e) => pickOre(e.target.value)}
                  className="bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base
                    focus:outline-none focus:border-dark-gold/50"
                >
                  <option value="">{t('map.deposits.oreAny')}</option>
                  {oreOptions.map((o) => (
                    <option key={o.oreCode} value={o.oreCode}>{o.name}</option>
                  ))}
                </select>
              </label>
            )}

            {botsWithPos.length > 0 && (
              <label className="flex items-center gap-1.5 text-skin-muted">
                <span>{t('map.deposits.fromBot')}:</span>
                <select
                  aria-label={t('map.deposits.fromBot')}
                  value={botId}
                  onChange={(e) => {
                    botTouchedRef.current = true
                    setBotId(e.target.value)
                  }}
                  className="bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base
                    focus:outline-none focus:border-dark-gold/50"
                >
                  {botsWithPos.map((b) => (
                    <option key={b.id} value={b.id}>{b.label}</option>
                  ))}
                  <option value="">{t('map.deposits.noBot')}</option>
                </select>
              </label>
            )}

            <label className="flex items-center gap-1.5 text-skin-muted">
              <span>{t('map.deposits.scope')}:</span>
              <select
                aria-label={t('map.deposits.scope')}
                value={scope}
                onChange={(e) => {
                  scopeTouchedRef.current = true
                  setScope(e.target.value)
                }}
                className="bg-dark-bg border border-dark-border rounded px-2 py-1 text-xs text-skin-base
                  focus:outline-none focus:border-dark-gold/50"
              >
                {botSat && (
                  <option value="bot">{t('map.deposits.scopeBotSat', { name: satLabel(botSat) })}</option>
                )}
                <option value="all">{t('map.deposits.scopeAll')}</option>
                {exploredSatellites.map((s) => (
                  <option key={s.id} value={s.id}>{satLabel(s)}</option>
                ))}
              </select>
            </label>

            {!ore && <label className="flex items-center gap-1.5 text-[11px] text-skin-muted cursor-pointer">
              <input
                type="checkbox"
                checked={unminedOnly}
                onChange={(e) => setUnminedOnly(e.target.checked)}
                className="accent-dark-gold"
              />
              {t('map.deposits.unminedOnly')}
            </label>}

            {!ore && <label className="flex items-center gap-1.5 text-[11px] text-skin-muted cursor-pointer">
              <input
                type="checkbox"
                checked={largeOnly}
                onChange={(e) => setLargeOnly(e.target.checked)}
                className="accent-dark-gold"
              />
              {t('map.deposits.largeOnly')}
            </label>}

            {!ore && originBot?.pos && (
              <div className="flex items-center gap-1 ml-auto" role="group">
                {(['nearest', 'richest'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setSort(mode)}
                    aria-pressed={sort === mode}
                    className={`text-[11px] px-2 py-0.5 rounded-md border transition-colors ${
                      sort === mode
                        ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40'
                        : 'bg-dark-bg text-skin-muted hover:text-skin-base border-dark-border'
                    }`}
                  >
                    {t(mode === 'nearest' ? 'map.deposits.sortNearest' : 'map.deposits.sortRichest')}
                  </button>
                ))}
              </div>
            )}
          </div>

          {topBlocks.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid="top-blocks">
              <span className="text-skin-muted" title={t('map.deposits.topBlocksHint')}>
                {t('map.deposits.topBlocks')}:
              </span>
              {topBlocks.map(({ ore: o, value }) => {
                const active = o.oreCode === ore?.oreCode
                return (
                  <button
                    key={o.oreCode}
                    type="button"
                    aria-pressed={active}
                    title={`${t(`map.formation.${o.kindKey}`)} · ${t('map.deposits.topBlocksHint')}`}
                    onClick={() => pickOre(active ? '' : o.oreCode)}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors ${active
                      ? 'bg-dark-gold/20 border-dark-gold/50'
                      : 'bg-dark-card border-dark-border hover:border-dark-gold/40'}`}
                  >
                    <span className="text-skin-base/90">{itemName(o.oreCode)}</span>
                    <span className="text-dark-gold font-mono text-[10px]">{o.shape.replace('x', '×')}</span>
                    <span className="text-green-300 tabular-nums">≈ {formatPrice(value, locale)} ₣</span>
                  </button>
                )
              })}
            </div>
          )}

          {rockInfo && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] rounded-lg border border-dark-border/60 bg-dark-bg/50 px-2.5 py-1.5">
              <span className="text-skin-muted">{t('map.deposits.oresLine', { ores: itemName(rockInfo.mainOre) })}</span>
              {rockInfo.formations.map((f) => {
                const active = f.shape === ore?.shape
                const body = (
                  <>
                    <span className="text-dark-gold font-mono text-[10px]">{f.shape.replace('x', '×')}</span>
                    <span>{t(`map.formation.${f.kindKey}`)}</span>
                    <span className="text-amber-300/90">({itemName(f.oreCode)})</span>
                  </>
                )
                const box = 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-skin-base/90'
                // asosiy ruda jinsning hamma blokidan chiqadi — uni alohida qidirishning ma'nosi yo'q
                return f.oreCode === rockInfo.mainOre ? (
                  <span key={f.shape} className={`${box} bg-dark-card border-dark-border`}>{body}</span>
                ) : (
                  <button
                    key={f.shape}
                    type="button"
                    aria-pressed={active}
                    title={t('map.deposits.findBlocks')}
                    onClick={() => setShape(active ? null : f.shape)}
                    className={`${box} transition-colors ${active
                      ? 'bg-dark-gold/20 border-dark-gold/50'
                      : 'bg-dark-card border-dark-border hover:border-dark-gold/40'}`}
                  >
                    {body}
                  </button>
                )
              })}
            </div>
          )}

          {!ore && !result.dominantMode && result.deposits.length > 0 && (
            <p className="text-[11px] text-amber-400/90">{t('map.deposits.rareFallback')}</p>
          )}

          {ore ? (
            <OreBlockList
              key={ore.oreCode}
              blocks={blocks}
              total={blocksQuery.data?.total ?? 0}
              loading={blocksQuery.isPending}
              failed={blocksQuery.isError && !blocksQuery.data}
              selectedId={selectedTargetId}
              hideSatellite={effectiveSatId != null}
              onWiden={effectiveSatId == null ? undefined : () => {
                scopeTouchedRef.current = true
                setScope('all')
              }}
              lang={lang}
              locale={locale}
              onSelect={(b) => onSelectBlock?.(b, ore, rockGroup, originBot)}
              onCopy={(pos) => void copyCoords(pos)}
            />
          ) : visible.length === 0 ? (
            <div className="rounded-lg border border-dark-border/60 bg-dark-bg/40 px-3 py-3 text-xs text-skin-muted flex flex-wrap items-center justify-between gap-2">
              <span>{t('map.deposits.empty')}</span>
              {result.totalCandidates > 0 && (unminedOnly || largeOnly) && (
                <div className="flex items-center gap-2">
                  {unminedOnly && (
                    <button
                      type="button"
                      onClick={() => setUnminedOnly(false)}
                      className="text-[11px] px-2 py-0.5 rounded border border-dark-gold/30 text-dark-gold hover:bg-dark-gold/15 transition-colors"
                    >
                      {t('map.deposits.showExplored')}
                    </button>
                  )}
                  {largeOnly && (
                    <button
                      type="button"
                      onClick={() => setLargeOnly(false)}
                      className="text-[11px] px-2 py-0.5 rounded border border-dark-gold/30 text-dark-gold hover:bg-dark-gold/15 transition-colors"
                    >
                      {t('map.deposits.showSmall')}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {visible.map((d, i) => {
                  const active = selectedTargetId === d.id
                  const coords = formatCoord(d.target[0], d.target[1])
                  return (
                    <div
                      key={d.id}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                        active
                          ? 'border-dark-gold/60 bg-dark-gold/10'
                          : 'border-dark-border/70 bg-dark-bg/40 hover:border-dark-border-hover hover:bg-dark-hover/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectDeposit(d, rockGroup, originBot)}
                        title={t('map.deposits.focusHint')}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left"
                      >
                        <span className="text-[11px] font-mono text-skin-dark w-5 shrink-0">#{i + 1}</span>
                        <Crosshair size={13} className={`shrink-0 ${active ? 'text-dark-gold' : 'text-skin-muted'}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono text-skin-base tabular-nums">{coords}</span>
                            {d.satellite && !effectiveSatId && (
                              <span className="text-[11px] text-skin-muted truncate">{satLabel(d.satellite)}</span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 text-[11px] text-skin-muted tabular-nums">
                            {d.distance != null && d.direction && (
                              <span className="text-dark-gold font-medium">
                                {COMPASS_ARROW[d.direction]} {t('map.deposits.distanceCells', { n: d.distance.toLocaleString(locale) })}
                              </span>
                            )}
                            <span>{t('map.deposits.chunksCount', { count: d.chunks })}</span>
                            <span className={d.avgHollow <= 10 ? 'text-green-400' : ''}>
                              {t('map.deposits.exploredPct', { pct: d.avgHollow })}
                            </span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyCoords(d.target)}
                        title={t('map.deposits.copyCoords')}
                        aria-label={`${t('map.deposits.copyCoords')}: ${coords}`}
                        className="p-1.5 rounded text-skin-muted hover:text-dark-gold hover:bg-dark-hover transition-colors shrink-0"
                      >
                        <Copy size={12} />
                      </button>
                    </div>
                  )
                })}
              </div>
              {result.deposits.length > INITIAL_VISIBLE && (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="text-[11px] text-dark-gold hover:underline"
                >
                  {showAll
                    ? t('common.showLess', { defaultValue: 'Скрыть' })
                    : `+${result.deposits.length - INITIAL_VISIBLE}`}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}

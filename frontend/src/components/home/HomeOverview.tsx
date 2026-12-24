import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight, ClipboardList, Clock, Coins, Hammer, LayoutDashboard, Route, Warehouse } from 'lucide-react'
import { useLocalizedField } from '../../hooks/useLanguage'
import { useCategories, useItems } from '../../hooks/useItems'
import { useContracts } from '../../hooks/useContracts'
import { useGameContracts } from '../../hooks/useGameContracts'
import { useInventory } from '../../hooks/useInventory'
import { useGameStorage } from '../../hooks/useGameStorage'
import { useCraftable } from '../../hooks/useCraftable'
import { useMarketHubs } from '../../hooks/useMarket'
import { useNow } from '../../hooks/useNow'
import { useRecipeBook } from '../../hooks/useRecipeBook'
import { isChainCraftable } from '../../api/craftable'
import type { CraftItem } from '../../api/types'
import DeadlineBadge from '../contracts/DeadlineBadge'
import ItemImageIcon from '../ui/ItemImageIcon'
import Spinner from '../ui/Spinner'
import { contractProgress, groupContracts } from '../../utils/contracts'
import { currentContracts } from '../../utils/gameContracts'
import { DEFAULT_CATEGORY_COLOR } from '../../utils/constants'
import { bestHubRows, hubProfit } from '../../utils/craftProfit'
import { formatKg, formatPrice, formatSigned, humanizeCode, intlLocale, relativeTime } from '../../utils/market'
import { marketFreshness, storageSummary, topCrafts, topRoutes } from '../../utils/overview'
import { hubLabel, isStale, storageSales, tradeRoutes } from '../../utils/trade'

const TOP = 3

interface TileProps {
  icon: ReactNode
  title: string
  to: string
  children: ReactNode
}

function Tile({ icon, title, to, children }: TileProps) {
  const { t } = useTranslation()
  return (
    <section className="panel p-4 flex flex-col min-w-0">
      <div className="flex items-center gap-2 mb-2.5">
        <h2 className="flex-1 min-w-0 text-xs uppercase tracking-wide text-skin-muted flex items-center gap-1.5">
          {icon}
          <span className="truncate">{title}</span>
        </h2>
        <Link
          to={to}
          className="shrink-0 text-[11px] text-skin-muted hover:text-skin-accent flex items-center gap-0.5 transition-colors"
        >
          {t('overview.open')} <ArrowRight size={11} />
        </Link>
      </div>
      {children}
    </section>
  )
}

const Muted = ({ children }: { children: ReactNode }) => <p className="text-xs text-skin-muted">{children}</p>

/**
 * Bosh sahifadagi xulosa (kirgan foydalanuvchiga): inventardan nima yasash mumkin, o'yindagi
 * ombor qancha turadi, eng foydali craftlar va savdo yo'llari, market narxlari qanchalik yangi.
 * Hisoblar tegishli sahifalarniki bilan bir xil (craftProfit, trade) — bu yerda faqat eng yaxshilari;
 * har blok o'z sahifasiga olib boradi.
 */
export default function HomeOverview() {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const items = useItems()
  const categories = useCategories()
  const contracts = useContracts()
  const game = useGameContracts()
  const now = useNow(60_000)
  const inventory = useInventory()
  const storages = useGameStorage()
  const market = useMarketHubs(true)
  const recipes = useRecipeBook()

  // Inventar sahifasidagi bilan bir xil kalit — natija keshdan bo'lishiladi
  const materials = useMemo(
    () => (inventory.data ?? []).map((e) => ({ itemId: e.itemId, quantity: e.quantity })),
    [inventory.data],
  )
  const craftable = useCraftable(materials)

  const itemById = useMemo(() => new Map((items.data ?? []).map((it) => [it.id, it])), [items.data])
  const hubById = useMemo(() => new Map(market.hubs.map((h) => [h.id, h])), [market.hubs])
  const colorOf = (it: CraftItem | undefined) =>
    categories.data?.find((c) => c.code === it?.categoryCode)?.color || DEFAULT_CATEGORY_COLOR

  // Craft foydasi sahifasining sukut rejimi: barcha hablar, ingredient ham, mahsulot ham — ask narxida
  const crafts = useMemo(() => {
    const its = items.data ?? []
    const recs = recipes.data ?? []
    if (its.length === 0 || recs.length === 0) return []
    const rows = bestHubRows(market.hubs.map((h) => hubProfit(h.id, its, recs, h.items, 'ask', 'ask')))
    return topCrafts(rows, TOP, (id) => itemById.get(id)?.inGame !== false)
  }, [items.data, recipes.data, market.hubs, itemById])
  const routes = useMemo(() => topRoutes(tradeRoutes(market.hubs), TOP), [market.hubs])
  const storage = useMemo(
    () => (storages.data?.length ? storageSummary(storages.data, storageSales(storages.data, market.hubs)) : null),
    [storages.data, market.hubs],
  )
  const fresh = useMemo(() => marketFreshness(market.hubs), [market.hubs])
  // O'yinda olingani birinchi, keyin qo'lda kiritilganlari
  const activeContracts = useMemo(() => [
    ...currentContracts(game.data, now).map((c) => ({
      key: `g:${c.instanceId}`,
      label: `${c.stage.company} — ${getField(c.stage.templateName, 'name')}`,
      pct: c.progressPct,
      deadline: c.expiresAt,
    })),
    ...groupContracts(contracts.data ?? [], now).active.map((c) => ({
      key: String(c.id),
      label: c.corporation ? `${c.corporation} — ${c.title}` : c.title,
      pct: Math.round(contractProgress(c) * 100),
      deadline: c.deadline,
    })),
  ], [contracts.data, game.data, now, getField])

  const fully = craftable.data?.filter((c) => c.fullyCraftable) ?? []
  const chain = craftable.data?.filter(isChainCraftable) ?? []
  const hasMarket = fresh.hubs > 0
  const marketLoading = market.loading
  const unitOf = (pieces: boolean | null | undefined) =>
    pieces === false ? t('inventory.gameStorage.kg') : t('inventory.gameStorage.pcs')
  const staleClock = (iso: string | null, title: string) =>
    isStale(iso) ? (
      <span title={title} className="shrink-0 inline-flex">
        <Clock size={11} className="text-amber-400" />
      </span>
    ) : null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-display tracking-wide text-skin-base flex items-center gap-1.5">
          <LayoutDashboard size={15} className="text-dark-gold" />
          {t('overview.title')}
        </h2>
        {hasMarket && (
          <Link to="/market" className="text-[11px] text-skin-muted hover:text-skin-accent transition-colors">
            {t('overview.market', {
              hubs: fresh.hubs,
              ago: fresh.latestAt ? relativeTime(fresh.latestAt, locale) : '—',
            })}
            {fresh.stale > 0 && (
              <span className="text-amber-400"> · {t('overview.marketStale', { count: fresh.stale })}</span>
            )}
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Tile icon={<Hammer size={13} className="text-dark-gold" />} title={t('overview.craft.title')} to="/inventory">
          {inventory.isLoading || (materials.length > 0 && craftable.isLoading) ? (
            <Spinner className="w-4 h-4" />
          ) : materials.length === 0 ? (
            <Muted>{t('overview.craft.empty')}</Muted>
          ) : craftable.isError ? (
            <Muted>—</Muted>
          ) : fully.length === 0 && chain.length === 0 ? (
            <Muted>{t('overview.craft.none')}</Muted>
          ) : (
            <>
              <p className="flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono text-skin-base">{fully.length}</span>
                <span className="text-xs text-skin-muted">{t('overview.craft.ready')}</span>
              </p>
              {chain.length > 0 && (
                <p className="text-xs text-dark-gold mt-0.5">{t('overview.craft.chain', { count: chain.length })}</p>
              )}
              {fully.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {fully.slice(0, TOP).map((c) => (
                    <li key={c.resultItemId} className="flex items-center gap-2 text-xs min-w-0">
                      <ItemImageIcon
                        imageUrl={c.imageUrl}
                        alt={getField(c, 'resultItemName')}
                        size={18}
                        fallbackColor={colorOf(itemById.get(c.resultItemId))}
                      />
                      <Link
                        to={`/items/${c.resultItemId}`}
                        className="flex-1 min-w-0 truncate text-skin-base hover:text-skin-accent transition-colors"
                      >
                        {getField(c, 'resultItemName')}
                      </Link>
                      <span className="shrink-0 font-mono text-green-300">
                        {formatKg(c.maxCraftable, locale)} {unitOf(c.pieces)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Tile>

        {storages.data && storages.data.length > 0 && (
          <Tile
            icon={<Warehouse size={13} className="text-dark-gold" />}
            title={t('overview.storage.title')}
            to="/trade?mode=storage"
          >
            {marketLoading || !storage ? (
              <Spinner className="w-4 h-4" />
            ) : (
              <>
                <p className="flex items-baseline gap-2" title={t('overview.storage.valueHint')}>
                  <span className="text-2xl font-bold font-mono text-skin-base">≈ {formatPrice(storage.revenue, locale)}</span>
                  <span className="text-xs text-skin-muted">₣</span>
                </p>
                <Muted>{t('overview.storage.kinds', { kinds: storage.kinds, sellable: storage.sellable })}</Muted>
                {storage.better > 0 && (
                  <Link
                    to="/trade?mode=storage"
                    className="mt-1.5 text-xs text-green-300 hover:text-green-200 transition-colors"
                  >
                    {t('overview.storage.better', {
                      count: storage.better,
                      gain: formatSigned(storage.gain, locale),
                    })}
                  </Link>
                )}
              </>
            )}
          </Tile>
        )}

        <Tile icon={<Coins size={13} className="text-dark-gold" />} title={t('overview.profit.title')} to="/profit">
          {marketLoading || items.isLoading || recipes.isLoading ? (
            <Spinner className="w-4 h-4" />
          ) : !hasMarket ? (
            <Muted>{t('overview.noMarket')}</Muted>
          ) : crafts.length === 0 ? (
            <Muted>{t('overview.profit.none')}</Muted>
          ) : (
            <ul className="space-y-1.5">
              {crafts.map((r) => {
                const it = itemById.get(r.id)
                const hub = hubById.get(r.hubId)
                return (
                  <li key={r.id} className="flex items-center gap-2 text-xs min-w-0">
                    <ItemImageIcon imageUrl={it?.imageUrl} alt={it ? getField(it, 'name') : ''} size={18} fallbackColor={colorOf(it)} />
                    <div className="flex-1 min-w-0">
                      <Link
                        to={`/items/${r.id}`}
                        className="block truncate text-skin-base hover:text-skin-accent transition-colors"
                      >
                        {it ? getField(it, 'name') || it.name : `#${r.id}`}
                      </Link>
                      <span className="flex items-center gap-1 text-[11px] text-skin-muted">
                        <span className="truncate">{hubLabel(hub)}</span>
                        {staleClock(hub?.capturedAt ?? null, t('overview.staleHint'))}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-green-300" title={t('profit.perHourHint')}>
                      {t('overview.profit.perHour', { value: formatSigned(r.perHour, locale) })}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Tile>

        <Tile icon={<Route size={13} className="text-dark-gold" />} title={t('overview.trade.title')} to="/trade">
          {marketLoading ? (
            <Spinner className="w-4 h-4" />
          ) : !hasMarket ? (
            <Muted>{t('overview.noMarket')}</Muted>
          ) : routes.length === 0 ? (
            <Muted>{t('trade.noRoutes')}</Muted>
          ) : (
            <ul className="space-y-1.5">
              {routes.map((r) => {
                const name = getField(r.item, 'name') || humanizeCode(r.code)
                const q = new URLSearchParams({ from: r.from, to: r.to, q: name })
                return (
                  <li key={`${r.code}-${r.from}-${r.to}`} className="flex items-center gap-2 text-xs min-w-0">
                    <ItemImageIcon imageUrl={r.item.imageUrl} alt={name} size={18} fallbackColor={DEFAULT_CATEGORY_COLOR} />
                    <div className="flex-1 min-w-0">
                      <Link
                        to={`/trade?${q}`}
                        className="block truncate text-skin-base hover:text-skin-accent transition-colors"
                      >
                        {name}
                      </Link>
                      <span className="flex items-center gap-1 text-[11px] text-skin-muted">
                        <span className="truncate">
                          {hubLabel(hubById.get(r.from))} → {hubLabel(hubById.get(r.to))}
                        </span>
                        {staleClock(r.oldestAt, t('trade.staleRoute'))}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-green-300" title={t('trade.profitHint')}>
                      {formatSigned(r.profit, locale)} ₣
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Tile>

        {activeContracts.length > 0 && (
          <Tile
            icon={<ClipboardList size={13} className="text-dark-gold" />}
            title={t('overview.contracts.title')}
            to="/contracts"
          >
            <ul className="space-y-2">
              {activeContracts.slice(0, TOP).map((c) => (
                <li key={c.key} className="flex items-center justify-between gap-2 text-xs min-w-0">
                  <div className="min-w-0 flex-1">
                    <Link to="/contracts" className="block truncate text-skin-base hover:text-skin-accent transition-colors">
                      {c.label}
                    </Link>
                    <span className="text-[11px] font-mono text-skin-muted">{c.pct}%</span>
                  </div>
                  <DeadlineBadge deadline={c.deadline} now={now} />
                </li>
              ))}
            </ul>
          </Tile>
        )}
      </div>
    </div>
  )
}

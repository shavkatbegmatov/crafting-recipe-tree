import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Home, RefreshCw, Warehouse } from 'lucide-react'
import type { GameStorage } from '../../api/gameStorage'
import { useLocalizedField } from '../../hooks/useLanguage'
import { formatKg, humanizeCode, intlLocale, relativeTime } from '../../utils/market'
import ItemImageIcon from '../ui/ItemImageIcon'

interface Props {
  storages: GameStorage[]
  /** Uy bazasi ombori inventarga yozilgan — sahifadagi ro'yxatni serverdan qayta olish. */
  onReloadInventory: () => void
  reloading: boolean
}

/**
 * O'yindagi baza omborlari (recorder yuborgan oxirgi holat). Uy bazasi ombori inventarga
 * avtomatik yoziladi — shu sababli u birinchi va ochiq turadi.
 */
export default function GameStoragePanel({ storages, onReloadInventory, reloading }: Props) {
  const { t, i18n } = useTranslation()
  const { getField } = useLocalizedField()
  const locale = intlLocale(i18n.language)
  const [open, setOpen] = useState<Record<string, boolean>>({})

  if (storages.length === 0) return null

  return (
    <section className="panel p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-skin-base flex items-center gap-1.5">
            <Warehouse size={15} className="text-dark-gold" /> {t('inventory.gameStorage.title')}
          </h2>
          <p className="text-xs text-skin-muted mt-0.5">{t('inventory.gameStorage.hint')}</p>
        </div>
        <button
          type="button"
          onClick={onReloadInventory}
          disabled={reloading}
          className="shrink-0 flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-dark-border
            text-skin-muted hover:text-skin-base hover:border-dark-border-hover transition-colors disabled:opacity-50"
        >
          <RefreshCw size={11} className={reloading ? 'animate-spin' : ''} /> {t('inventory.gameStorage.reload')}
        </button>
      </div>

      {storages.map((s) => {
        const isOpen = open[s.baseId] ?? s.home
        const unknown = s.items.filter((i) => i.itemId == null).length
        return (
          <div key={s.baseId} className="rounded border border-dark-border bg-dark-bg/40">
            <button
              type="button"
              onClick={() => setOpen((o) => ({ ...o, [s.baseId]: !isOpen }))}
              aria-expanded={isOpen}
              className="w-full flex items-center gap-2 px-3 py-2 text-left"
            >
              {isOpen ? <ChevronDown size={14} className="text-skin-muted" /> : <ChevronRight size={14} className="text-skin-muted" />}
              <span className="text-sm text-skin-base truncate">{s.baseName || s.baseId}</span>
              {s.home && (
                <span className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-dark-gold/15 text-dark-gold border border-dark-gold/30 shrink-0">
                  <Home size={10} /> {t('inventory.gameStorage.home')}
                </span>
              )}
              <span className="ml-auto text-[11px] text-skin-dark shrink-0">
                {t('inventory.gameStorage.itemsCount', { count: s.items.length })} ·{' '}
                <span title={new Date(s.capturedAt).toLocaleString(locale)}>
                  {relativeTime(s.capturedAt, locale)}
                </span>
              </span>
            </button>
            {isOpen && (
              <div className="px-3 pb-3 space-y-2">
                {s.items.length === 0 ? (
                  <p className="text-xs text-skin-dark py-2">{t('inventory.gameStorage.empty')}</p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
                    {s.items.map((it) => (
                      <div key={it.code} className="flex items-center gap-2 py-0.5 text-sm min-w-0">
                        <ItemImageIcon imageUrl={it.imageUrl} alt={it.code} size={18} />
                        {it.itemId != null ? (
                          <Link to={`/items/${it.itemId}`} className="flex-1 truncate text-skin-base hover:text-skin-accent">
                            {getField(it, 'name') || humanizeCode(it.code)}
                          </Link>
                        ) : (
                          <span className="flex-1 truncate text-skin-muted" title={t('inventory.gameStorage.notInCatalog')}>
                            {humanizeCode(it.code)}
                          </span>
                        )}
                        <span className="font-mono text-xs text-dark-gold shrink-0">
                          {formatKg(it.amountKg, locale)} {it.pieces ? t('inventory.gameStorage.pcs') : t('inventory.gameStorage.kg')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {unknown > 0 && (
                  <p className="text-[11px] text-skin-dark">{t('inventory.gameStorage.unknownHint', { count: unknown })}</p>
                )}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

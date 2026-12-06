import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertCircle, Hammer } from 'lucide-react'
import { useLocalizedField } from '../../hooks/useLanguage'
import ItemImageIcon from '../ui/ItemImageIcon'
import NotInGameBadge from '../ui/NotInGameBadge'
import { isChainCraftable, shortCount, type CraftableItem } from '../../api/craftable'
import { formatKg, intlLocale } from '../../utils/market'

function fmt(n: number): string {
  return String(Math.round(n * 10000) / 10000)
}

// Tayyorlik foiziga ko'ra rang (Bosqich 1 daraxt ranglariga mos: yetarli/qisman/yo'q)
function barColor(pct: number): string {
  if (pct >= 75) return '#4a9a5a'
  if (pct >= 40) return '#c8a050'
  return '#c2554a'
}

interface Props {
  item: CraftableItem
  categoryColor: string
  /** Karta ostidagi qo'shimcha qism (inventarda — yasash yoki xomashyoni sotish hisobi) */
  children?: ReactNode
}

/**
 * "Nima yasay olaman" natija kartasi — to'liq yasaladigan (yashil badge), oraliq itemlarni ham
 * yasab yasaladigan (oltin badge + avval yasaladiganlar) yoki qisman (tayyorlik progress bari +
 * yetishmayotgan ingredientlar) ko'rinishida. CraftableSearchPage va InventoryPage o'rtasida
 * bo'lishiladi.
 */
export default function CraftableResultCard({ item: c, categoryColor, children }: Props) {
  const { t, i18n } = useTranslation()
  const locale = intlLocale(i18n.language)
  const { getField } = useLocalizedField()
  const pct = Math.round(c.completeness * 100)
  const color = barColor(pct)
  const chain = isChainCraftable(c)
  // Birlik noma'lum bo'lsa (o'yin kodi yo'q) — avvalgidek dona
  const unitOf = (pieces: boolean | null | undefined) =>
    pieces === false ? t('inventory.gameStorage.kg') : t('inventory.gameStorage.pcs')
  const canMake = (count: number) =>
    c.pieces === false ? t('craftable.canMakeKg', { count }) : t('craftable.canMake', { count })

  return (
    <div className="panel p-3">
      <div className="flex items-center gap-2.5">
        <ItemImageIcon
          imageUrl={c.imageUrl}
          alt={getField(c, 'resultItemName')}
          size={28}
          fallbackColor={categoryColor}
        />
        <Link
          to={`/items/${c.resultItemId}`}
          className="flex-1 text-sm text-skin-base hover:text-skin-accent truncate transition-colors"
        >
          {getField(c, 'resultItemName')}
        </Link>
        {c.inGame === false && <NotInGameBadge />}
        {c.fullyCraftable ? (
          <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-green-500/15 text-green-300 border border-green-500/30">
            {canMake(c.maxCraftable)}
          </span>
        ) : chain ? (
          <span
            className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-dark-gold/15 text-dark-gold border border-dark-gold/30"
            title={t('craftable.chainHint')}
          >
            {canMake(c.chainCraftable ?? 0)}
          </span>
        ) : (
          <span
            className="shrink-0 text-[11px] px-2 py-0.5 rounded-full font-medium"
            style={{ backgroundColor: `${color}22`, color, border: `1px solid ${color}55` }}
          >
            {t('craftable.missingCount', { count: shortCount(c) })}
          </span>
        )}
      </div>

      {chain && (c.intermediates?.length ?? 0) > 0 && (
        <div className="mt-2 pl-1 space-y-0.5 text-[11px]">
          <p className="text-skin-muted">{t('craftable.chainFirst', { unit: unitOf(c.pieces) })}</p>
          {c.intermediates!.map((s) => (
            <div key={s.itemId} className="flex items-center gap-1.5">
              <Hammer size={11} className="text-dark-gold/80 shrink-0" />
              <Link to={`/items/${s.itemId}`} className="text-skin-base hover:text-skin-accent transition-colors">
                {getField(s, 'name')}
              </Link>
              <span className="text-skin-muted">— {formatKg(s.quantity, locale)} {unitOf(s.pieces)}</span>
            </div>
          ))}
        </div>
      )}

      {!c.fullyCraftable && !chain && (
        <>
          {/* Tayyorlik progress bari */}
          <div className="mt-2.5 flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-dark-bg/70 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pct}%`, backgroundColor: color }}
              />
            </div>
            <span className="text-[11px] font-mono shrink-0" style={{ color }}>{pct}%</span>
          </div>
          {/* Aslida yetmaydigan xomashyo (oraliqlar yasab olinadi deb); eski javobda — retseptdagi ingredientlar */}
          {c.rawShortfall && c.rawShortfall.length > 0 ? (
            <div className="mt-2 pl-1 space-y-0.5 text-[11px]">
              <p className="text-skin-muted" title={t('craftable.shortHint')}>
                {t('craftable.shortTitle', { unit: unitOf(c.pieces) })}
              </p>
              {c.rawShortfall.map((s) => (
                <div key={s.itemId} className="flex items-center gap-1.5">
                  <AlertCircle size={11} className="text-amber-400 shrink-0" />
                  <Link to={`/items/${s.itemId}`} className="text-skin-base hover:text-skin-accent transition-colors">
                    {getField(s, 'name')}
                  </Link>
                  <span className="text-skin-muted">— {formatKg(s.quantity, locale)} {unitOf(s.pieces)}</span>
                </div>
              ))}
            </div>
          ) : c.missing.length > 0 && (
            <div className="mt-2 pl-1 space-y-0.5">
              {c.missing.map((m) => (
                <div key={m.itemId} className="flex items-center gap-1.5 text-[11px]">
                  <AlertCircle size={11} className="text-amber-400 shrink-0" />
                  <span className="text-skin-base">{getField(m, 'name')}</span>
                  <span className="text-skin-muted">
                    — {t('craftable.needHave', { need: fmt(m.required), have: fmt(m.have) })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {children}
    </div>
  )
}

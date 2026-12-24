import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, X } from 'lucide-react'
import ItemImageIcon from '../ui/ItemImageIcon'
import type { MiningBot, MiningProfile } from '../../api/map'
import type { BlockDrop } from '../../utils/mapDepositInfo'
import { dropBreakdown, dropsValue, type DropStage } from '../../utils/miningBreakdown'
import type { SaleRevenue } from '../../utils/miningValue'
import { formatPrice } from '../../utils/market'

/** Xaritadagi o'ng tugma oynasida ko'rsatiladigan hujayra (yoki blok) ma'lumoti. */
export interface CellMenuInfo {
  /** Oyna yorlig'i: o'yindagidek «Скала» — jins, qolganlari — oddiy katak. */
  isRock: boolean
  title: string
  /** Sarlavha ostidagi izoh: jins nomi yoki tushuntirish. */
  note: string | null
  /** Protofluid: o'rnida nima paydo bo'lishi haqidagi taxmin. */
  forecast?: string | null
  /** `null` — joy hali ko'rilmagan yoki hujayralar yuklanmagan. */
  flags: { walkable: boolean; diggable: boolean } | null
  /** Blok o'lchami, masalan «2×2»; yakka hujayrada `null`. */
  shape: string | null
  drops: BlockDrop[]
}

/** To'liq hisob uchun: ko'nikmalar, sputnik bonusi va hisobga olinadigan bot. */
export interface CellMenuMining {
  skills: MiningProfile['skills']
  region: number
  bots: { id: string; label: string; mining: MiningBot }[]
  botId: string | null
  onBot: (id: string) => void
}

interface Props {
  cell: [number, number]
  info: CellMenuInfo
  /** `null` — ko'paytmalar hali kelmagan: faqat bazaviy drop. */
  mining?: CellMenuMining | null
  /** Tanlangan blokning ekrandagi to'rtburchagi — oyna uning yonida turadi. */
  anchor: { left: number; top: number; right: number }
  size: { w: number; h: number }
  marked: boolean
  onToggleMark: () => void
  onClose: () => void
  itemLabel: (code: string) => { name: string; imageUrl?: string | null }
  /** Bozordagi eng yaxshi xarid narxi, ₣/kg — blokning puldagi qiymati uchun. */
  sale?: SaleRevenue
  locale: string
}

const GAP = 10
const EDGE = 8

/**
 * Xaritada o'ng tugma bosilganda chiqadigan oyna — ko'rinishi va tarkibi o'yinnikidek: blok nomi,
 * joyi, o'tsa/qazsa bo'lishi, dropning to'liq hisobi va belgi qo'yish (L). Tashqariga bosilsa yoki
 * Escape bosilsa yopiladi.
 */
export default function MapCellMenu({
  cell, info, mining = null, anchor, size, marked, onToggleMark, onClose, itemLabel, sale, locale,
}: Props) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })

  useLayoutEffect(() => {
    const el = ref.current
    if (el && (el.offsetWidth !== box.w || el.offsetHeight !== box.h)) {
      setBox({ w: el.offsetWidth, h: el.offsetHeight })
    }
  })

  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.code === 'KeyL' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target)) onToggleMark()
      else return
      e.preventDefault()
    }
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [onClose, onToggleMark])

  // o'ngda joy bo'lsa — o'ngda, bo'lmasa chapda; ikkalasida ham sig'masa — ekran ichida
  const right = anchor.right + GAP
  const left = right + box.w + EDGE <= size.w ? right : anchor.left - GAP - box.w
  const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max))
  const x = clamp(left, size.w - box.w - EDGE)
  const y = clamp(anchor.top - 24, size.h - box.h - EDGE)

  const num = (v: number, min: number, max: number) =>
    v.toLocaleString(locale, { minimumFractionDigits: min, maximumFractionDigits: max })
  const amount = (kg: number, pct: number) => t('map.menu.dropLine', { kg: num(kg, 2, 2), pct: num(pct, 0, 1) })

  const bot = mining?.bots.find((b) => b.id === mining.botId) ?? null
  const value = sale ? dropsValue(info.drops, sale,
    mining && { skills: mining.skills, bot: bot?.mining ?? null, region: mining.region }) : null
  const stageLabel = (s: DropStage): string => {
    if (s.kind === 'skill') return t(`map.menu.skill.${s.code}`)
    if (s.kind === 'drill') return t(`map.menu.drill.${s.code ?? 'Drill'}`)
    if (s.kind === 'body') return s.code ? itemLabel(s.code).name.toLocaleLowerCase(locale) : t('map.menu.body')
    return t(`map.menu.${s.kind}`)
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={info.title}
      tabIndex={-1}
      data-testid="map-cell-menu"
      className="absolute z-20 w-[272px] max-w-[calc(100%-16px)] flex flex-col text-[#4a3210] text-xs
        outline-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.6)]"
      style={{ left: x, top: y, maxHeight: size.h - EDGE * 2, visibility: box.w ? 'visible' : 'hidden' }}
    >
      <span
        className="self-start pl-2.5 pr-6 py-0.5 bg-[#a4722a] text-[#ffe5a3]"
        style={{ clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 100%, 0 100%)' }}
      >
        {t(info.isRock ? 'map.menu.rock' : 'map.menu.cell')}
      </span>
      <div className="min-h-0 overflow-y-auto bg-[#ffe5a3] border-2 border-[#64471b] px-3 py-2.5 divide-y divide-[#d9b978]">
        <div className="pb-2">
          <div className="text-base leading-tight uppercase tracking-wide break-words">{info.title}</div>
          <div className="mt-0.5 italic text-[11px] text-[#7a5a20] tabular-nums">[{cell[0]}, {cell[1]}]</div>
        </div>
        {info.note && (
          <div className="py-2 leading-snug space-y-1.5">
            <p>{info.note}</p>
            {info.forecast && <p className="font-semibold">{info.forecast}</p>}
          </div>
        )}
        {info.flags && (
          <ul className="py-2 space-y-0.5">
            <Flag on={info.flags.walkable} label={t(info.flags.walkable ? 'map.menu.walkable' : 'map.menu.notWalkable')} />
            <Flag on={info.flags.diggable} label={t(info.flags.diggable ? 'map.menu.diggable' : 'map.menu.notDiggable')} />
          </ul>
        )}
        {info.flags?.diggable && info.isRock && (
          <div className="pt-2">
            <div>{info.shape ? t('map.menu.dropShape', { shape: info.shape }) : t('map.menu.drop')}</div>
            {info.drops.length === 0 && <div className="mt-1 text-[#7a5a20]">{t('map.menu.noDrop')}</div>}
            {info.drops.map((d) => {
              const label = itemLabel(d.code)
              const sum = mining && dropBreakdown(d, mining.skills, bot?.mining ?? null, mining.region)
              return (
                <div key={d.code} className="mt-1.5">
                  <div className="flex items-start gap-1.5">
                    <ItemImageIcon imageUrl={label.imageUrl ?? null} alt="" size={16} />
                    <span className="min-w-0 flex-1 break-words">{label.name}</span>
                    {!sum && <span className="shrink-0 font-semibold tabular-nums">{amount(d.kg, d.pct)}</span>}
                  </div>
                  {sum && (
                    <dl className="mt-0.5 pl-[22px] text-[11px] leading-[1.35] tabular-nums">
                      <Row label={t('map.menu.base')} value={amount(d.kg, d.pct)} />
                      {sum.stages.map((s) => (
                        <Row
                          key={s.kind + s.code}
                          label={stageLabel(s)}
                          value={t(s.kind === 'drill' ? 'map.menu.multPct' : 'map.menu.mult', { n: num(s.mult, 0, 2) })}
                        />
                      ))}
                      <Row total label={t('map.menu.total')} value={amount(sum.kg, sum.pct)} />
                    </dl>
                  )}
                </div>
              )
            })}
            {value != null && (
              <div
                className="mt-2 flex items-baseline justify-between gap-2 border-t border-dashed border-[#d9b978] pt-1.5"
                title={t('map.menu.valueHint')}
              >
                <span className="min-w-0 break-words">{t('map.menu.value')}</span>
                <span className="shrink-0 font-semibold tabular-nums">≈ {formatPrice(value, locale)} ₣</span>
              </div>
            )}
            {info.drops.length > 0 && !mining && (
              <div className="mt-1.5 italic text-[11px] text-[#7a5a20]">{t('map.menu.baseDrop')}</div>
            )}
            {info.drops.length > 0 && mining && mining.bots.length > 0 && (
              <label className="mt-2 flex items-center gap-1.5 text-[11px] text-[#7a5a20]">
                <span className="shrink-0">{t('map.menu.forBot')}</span>
                <select
                  value={mining.botId ?? ''}
                  onChange={(e) => mining.onBot(e.target.value)}
                  className="min-w-0 flex-1 truncate rounded-sm border border-[#a4722a] bg-[#fff1c9] px-1 py-0.5
                    text-[#4a3210] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#64471b]"
                >
                  {mining.bots.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
              </label>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onToggleMark}
        className="mt-1 flex items-center gap-2 px-2 py-1.5 bg-[#5c4536] text-[#f0cf9c] uppercase text-left
          hover:bg-[#6f5443] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffe5a3]"
      >
        <kbd className="shrink-0 w-4 h-4 grid place-items-center rounded-sm bg-[#fcdfb9] text-[#3b2a18] text-[10px]
          font-sans font-bold">L</kbd>
        {t(marked ? 'map.menu.unmark' : 'map.menu.mark')}
      </button>
    </div>
  )
}

function Row({ label, value, total = false }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 ${total ? 'font-semibold text-xs' : 'italic text-[#7a5a20]'}`}>
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className="shrink-0">{value}</dd>
    </div>
  )
}

function Flag({ on, label }: { on: boolean; label: string }) {
  const Icon = on ? Check : X
  return (
    <li className="flex items-center gap-2">
      <Icon size={13} className="shrink-0" aria-hidden="true" /> {label}
    </li>
  )
}

function isTyping(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}

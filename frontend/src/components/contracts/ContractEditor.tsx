import { useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarPlus, Loader2, Save, X } from 'lucide-react'
import type { Contract, SaveContractPayload } from '../../api/contracts'
import { useCreateContract, useUpdateContract } from '../../hooks/useContracts'
import { isoToLocalInput, localInputToIso } from '../../utils/contracts'
import { formatQty, parseDecimal, roundQty } from '../../utils/decimal'
import { toast } from '../../utils/toast'
import MaterialPicker, { type PickedItem } from '../items/MaterialPicker'

interface Props {
  /** Berilmasa — yangi kontrakt. */
  initial?: Contract
  /** Avval kiritilgan kontraktlar — korporatsiya, nom va loyihaga takliflar. */
  suggestFrom?: readonly Contract[]
  onDone: () => void
}

const DAY_MS = 24 * 60 * 60 * 1000
const QUICK_DAYS = [1, 2, 3, 7]
const MAX_REWARD = 1_000_000_000
/** O'yindagi kompaniyalar (hamma tilda bir xil yoziladi). */
const COMPANIES = ['Marex', 'Valtera', 'Clarion']

const inputCls =
  'w-full bg-dark-bg border border-dark-border rounded px-3 py-2 text-sm text-skin-base placeholder:text-skin-muted/50 focus:outline-none focus:border-dark-gold/50'
const labelCls = 'block text-[11px] font-medium text-skin-muted mb-1'

/** Bo'sh matn → null (backend ham shunday saqlaydi). */
const orNull = (s: string) => (s.trim() ? s.trim() : null)

/** Takrorlanmas (harf kattaligiga qaramay) va bo'sh bo'lmagan qiymatlar. */
function distinct(values: readonly (string | null)[]): string[] {
  const seen = new Map<string, string>()
  for (const v of values) if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v)
  return [...seen.values()]
}

/**
 * Kontrakt qo'shish / tahrirlash formasi. O'yindagi kontrakt oynasidagi maydonlar:
 * korporatsiya, nom, loyiha, raqam, mukofot, muddat va talablar (kasr miqdor bilan).
 */
export default function ContractEditor({ initial, suggestFrom, onDone }: Props) {
  const { t } = useTranslation()
  const create = useCreateContract()
  const update = useUpdateContract()
  const saving = create.isPending || update.isPending

  const [corporation, setCorporation] = useState(initial?.corporation ?? '')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [project, setProject] = useState(initial?.project ?? '')
  const [referenceCode, setReferenceCode] = useState(initial?.referenceCode ?? '')
  const [rewardText, setRewardText] = useState(initial?.reward != null ? formatQty(initial.reward, 2) : '')
  const [deadlineLocal, setDeadlineLocal] = useState(isoToLocalInput(initial?.deadline ?? null))
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [requirements, setRequirements] = useState<PickedItem[]>(
    initial?.requirements.map((r) => ({ id: r.itemId, quantity: r.requiredQuantity })) ?? [],
  )
  const [error, setError] = useState<string | null>(null)

  const suggestions = useMemo(() => {
    const past = suggestFrom ?? []
    return {
      corporation: distinct([...past.map((c) => c.corporation), ...COMPANIES]),
      title: distinct(past.map((c) => c.title)),
      project: distinct(past.map((c) => c.project)),
    }
  }, [suggestFrom])

  // Tahrirlashda topshirilgan miqdorlar saqlanib qoladi (kerakli miqdordan oshmagan holda).
  const deliveredOf = (itemId: number) => initial?.requirements.find((r) => r.itemId === itemId)?.deliveredQuantity ?? 0

  const setDeadlineInDays = (days: number) =>
    setDeadlineLocal(isoToLocalInput(new Date(Date.now() + days * DAY_MS).toISOString()))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return setError(t('contracts.titleRequired'))
    if (requirements.length === 0) return setError(t('contracts.requirementsRequired'))
    let reward: number | null = null
    if (rewardText.trim()) {
      const n = parseDecimal(rewardText)
      if (n === null || n < 0 || n > MAX_REWARD) return setError(t('contracts.rewardInvalid'))
      reward = roundQty(n, 2)
    }
    setError(null)

    const payload: SaveContractPayload = {
      corporation: orNull(corporation),
      title: title.trim(),
      project: orNull(project),
      referenceCode: orNull(referenceCode),
      reward,
      deadline: localInputToIso(deadlineLocal),
      notes: orNull(notes),
      requirements: requirements.map((r) => {
        const required = roundQty(r.quantity)
        return { itemId: r.id, requiredQuantity: required, deliveredQuantity: Math.min(deliveredOf(r.id), required) }
      }),
    }
    const onSuccess = () => {
      toast.success(t('contracts.savedToast'))
      onDone()
    }
    if (initial) update.mutate({ id: initial.id, payload, reorder: true }, { onSuccess })
    else create.mutate(payload, { onSuccess })
  }

  return (
    <form onSubmit={submit} className="panel p-4 space-y-4" aria-label={initial ? t('contracts.edit') : t('contracts.new')}>
      <h2 className="text-sm font-semibold text-skin-base">{initial ? t('contracts.edit') : t('contracts.new')}</h2>

      <datalist id="contract-corporations">{suggestions.corporation.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="contract-titles">{suggestions.title.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="contract-projects">{suggestions.project.map((v) => <option key={v} value={v} />)}</datalist>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="contract-corporation">{t('contracts.corporation')}</label>
          <input id="contract-corporation" value={corporation} maxLength={100} onChange={(e) => setCorporation(e.target.value)}
            placeholder="Marex" className={inputCls} list="contract-corporations" autoComplete="off" />
        </div>
        <div>
          <label className={labelCls} htmlFor="contract-title">{t('contracts.titleField')} *</label>
          <input id="contract-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)}
            placeholder={t('contracts.titlePlaceholder')} className={inputCls} list="contract-titles" autoComplete="off" required />
        </div>
        <div>
          <label className={labelCls} htmlFor="contract-project">{t('contracts.project')}</label>
          <input id="contract-project" value={project} maxLength={200} onChange={(e) => setProject(e.target.value)}
            placeholder={t('contracts.projectPlaceholder')} className={inputCls} list="contract-projects" autoComplete="off" />
        </div>
        <div>
          <label className={labelCls} htmlFor="contract-ref">{t('contracts.referenceCode')}</label>
          <input id="contract-ref" value={referenceCode} maxLength={50} onChange={(e) => setReferenceCode(e.target.value)}
            placeholder="18207/23" className={`${inputCls} font-mono`} />
        </div>
        <div>
          <label className={labelCls} htmlFor="contract-reward">{t('contracts.reward')} (₣)</label>
          <input id="contract-reward" value={rewardText} inputMode="decimal" onChange={(e) => setRewardText(e.target.value)}
            placeholder="5000.00" className={`${inputCls} font-mono`} />
        </div>
        <div>
          <label className={labelCls} htmlFor="contract-deadline">{t('contracts.deadline')}</label>
          <input id="contract-deadline" type="datetime-local" value={deadlineLocal}
            onChange={(e) => setDeadlineLocal(e.target.value)} className={inputCls} />
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            {QUICK_DAYS.map((d) => (
              <button key={d} type="button" onClick={() => setDeadlineInDays(d)}
                className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border border-dark-border text-skin-muted hover:text-dark-gold hover:border-dark-gold/40 transition-colors">
                <CalendarPlus size={11} /> {t('contracts.inDays', { days: d })}
              </button>
            ))}
            {deadlineLocal && (
              <button type="button" onClick={() => setDeadlineLocal('')}
                className="text-[11px] px-2 py-0.5 rounded-full border border-dark-border text-skin-muted hover:text-skin-base transition-colors">
                {t('contracts.noDeadline')}
              </button>
            )}
          </div>
        </div>
      </div>

      <div>
        <span className={labelCls}>{t('contracts.requirements')} *</span>
        <MaterialPicker
          selected={requirements}
          onChange={setRequirements}
          allowDecimal
          searchPlaceholder={t('contracts.requirementsSearch')}
          emptyHint={t('contracts.requirementsEmpty')}
          targetsLabel={t('contracts.requirementsHint')}
        />
      </div>

      <div>
        <label className={labelCls} htmlFor="contract-notes">{t('contracts.notes')}</label>
        <textarea id="contract-notes" value={notes} maxLength={500} rows={2} onChange={(e) => setNotes(e.target.value)}
          placeholder={t('contracts.notesPlaceholder')} className={`${inputCls} resize-y`} />
      </div>

      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}

      <div className="flex items-center gap-2">
        <button type="submit" disabled={saving}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30 hover:bg-dark-gold/25 disabled:opacity-50 transition-colors">
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} {t('contracts.save')}
        </button>
        <button type="button" onClick={onDone} disabled={saving}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-dark-border text-skin-muted hover:text-skin-base disabled:opacity-50 transition-colors">
          <X size={13} /> {t('contracts.cancel')}
        </button>
      </div>
    </form>
  )
}

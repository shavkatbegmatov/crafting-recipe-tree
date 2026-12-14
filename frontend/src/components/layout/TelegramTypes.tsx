import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { setTelegramMuted, type TelegramStatus } from '../../api/telegram'
import { TELEGRAM_KEY } from '../../hooks/useTelegram'
import { TELEGRAM_TYPE_GROUPS, isGroupOn, toggleGroup, type TelegramTypeGroup } from '../../utils/telegramTypes'
import { toast } from '../../utils/toast'

/**
 * Profil menyusida: Telegram'ga qaysi bildirishnomalar ketishi. Yig'ilgan holda faqat
 * "Что присылать · 4 из 5" ko'rinadi; ochilganda — har guruh uchun belgi. Belgi bosilishi bilan
 * saqlanadi (ekranda darhol, xato bo'lsa oldingi holat qaytadi). Saytdagi bildirishnomalar
 * o'zgarmaydi — faqat Telegram nusxasi.
 */
export default function TelegramTypes({ status }: { status: TelegramStatus }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const muted = status.mutedTypes ?? []
  const on = TELEGRAM_TYPE_GROUPS.filter((g) => isGroupOn(g, muted)).length

  const toggle = async (group: TelegramTypeGroup, value: boolean) => {
    const next = toggleGroup(muted, group, value)
    qc.setQueryData<TelegramStatus>(TELEGRAM_KEY, { ...status, mutedTypes: next })
    setSaving(true)
    try {
      qc.setQueryData(TELEGRAM_KEY, await setTelegramMuted(next))
    } catch {
      qc.setQueryData<TelegramStatus>(TELEGRAM_KEY, status)
      toast.error(t('telegram.error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-1.5" data-testid="telegram-types">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11px] text-skin-muted hover:text-dark-gold"
      >
        <ChevronDown size={12} className={`transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
        {t('telegram.typesTitle')}
        <span className={on < TELEGRAM_TYPE_GROUPS.length ? 'text-amber-400' : 'text-skin-dark'}>
          · {t('telegram.typesCount', { on, total: TELEGRAM_TYPE_GROUPS.length })}
        </span>
      </button>
      {open && (
        <div className="mt-1.5 pl-4 space-y-1">
          {TELEGRAM_TYPE_GROUPS.map((g) => (
            <label key={g.key} className="flex items-center gap-1.5 text-[11px] text-skin-muted cursor-pointer">
              <input
                type="checkbox"
                checked={isGroupOn(g, muted)}
                disabled={saving}
                onChange={(e) => toggle(g, e.target.checked)}
                className="accent-dark-gold"
                data-group={g.key}
              />
              {t(`telegram.type.${g.key}`)}
            </label>
          ))}
          <p className={`text-[10px] pt-0.5 ${on === 0 ? 'text-amber-400' : 'text-skin-dark'}`}>
            {on === 0 ? t('telegram.typesNone') : t('telegram.typesHint')}
          </p>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { Image } from 'lucide-react'
import { setTelegramImageMode, type TelegramImageMode as Mode, type TelegramStatus } from '../../api/telegram'
import { TELEGRAM_KEY } from '../../hooks/useTelegram'
import { toast } from '../../utils/toast'

const MODES: Mode[] = ['preview', 'photo', 'off']

/**
 * Profil menyusida: Telegram xabarlarida material rasmlarini ko'rsatish usulini tanlash —
 * ixcham prevyu ({@code preview}), alohida rasm kartochkasi ({@code photo}) yoki rasmsiz ({@code off}).
 */
export default function TelegramImageMode({ status }: { status: TelegramStatus }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [saving, setSaving] = useState(false)
  const current: Mode = status.imageMode === 'photo' || status.imageMode === 'off' ? status.imageMode : 'preview'

  const select = async (mode: Mode) => {
    if (mode === current || saving) return
    qc.setQueryData<TelegramStatus>(TELEGRAM_KEY, { ...status, imageMode: mode })
    setSaving(true)
    try {
      qc.setQueryData(TELEGRAM_KEY, await setTelegramImageMode(mode))
    } catch {
      qc.setQueryData<TelegramStatus>(TELEGRAM_KEY, status)
      toast.error(t('telegram.error'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-2 space-y-1" data-testid="telegram-image-mode">
      <div className="flex items-center gap-1.5 text-[11px] text-skin-muted">
        <Image size={11} className="shrink-0" aria-hidden="true" />
        <span>{t('telegram.imageModeTitle')}</span>
      </div>
      <div className="flex items-center gap-1">
        {MODES.map((m) => {
          const active = m === current
          return (
            <button
              key={m}
              type="button"
              disabled={saving}
              aria-pressed={active}
              data-mode={m}
              onClick={() => select(m)}
              className={`px-2 py-0.5 rounded text-[11px] border transition-colors ${
                active
                  ? 'bg-dark-gold/20 text-dark-gold border-dark-gold/40 font-medium'
                  : 'bg-dark-bg text-skin-muted border-dark-border hover:text-skin-base'
              }`}
            >
              {t(`telegram.imageMode_${m}`)}
            </button>
          )
        })}
      </div>
      <p className="text-[10px] text-skin-dark">{t(`telegram.imageModeHint_${current}`)}</p>
    </div>
  )
}

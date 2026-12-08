import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { RefreshCw, X } from 'lucide-react'
import { useAppUpdate, type AppUpdateOptions } from '../../hooks/useAppUpdate'

interface Props extends AppUpdateOptions {
  reload?: () => void
}

/**
 * Saytning yangi versiyasi chiqqanini bildiradi va sahifani yangilashni taklif qiladi.
 * Avtomatik yangilamaymiz: foydalanuvchi yozayotgan narsasini yo'qotib qo'ymasin.
 */
export default function AppUpdateNotice({ reload = () => window.location.reload(), ...options }: Props) {
  const { t } = useTranslation()
  const { available, snooze } = useAppUpdate(options)

  if (!available) return null

  // Mobil ekranda chat tugmasi (pastki o'ng burchak) ustida turadi
  return createPortal(
    <div
      role="status"
      aria-live="polite"
      data-testid="app-update-notice"
      className="fixed bottom-20 left-1/2 z-[100] flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-3
                 rounded-lg border border-dark-gold/40 bg-dark-card px-4 py-3 shadow-2xl shadow-black/50 sm:bottom-4"
    >
      <RefreshCw size={18} className="shrink-0 text-dark-gold" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-skin-base">{t('appUpdate.title')}</p>
        <p className="text-xs leading-snug text-skin-muted">{t('appUpdate.hint')}</p>
      </div>
      <button type="button" onClick={reload} className="btn-primary shrink-0 px-3 py-1.5" data-testid="app-update-reload">
        {t('appUpdate.reload')}
      </button>
      <button
        type="button"
        onClick={snooze}
        className="shrink-0 text-skin-muted transition-colors hover:text-skin-base"
        title={t('appUpdate.later')}
        aria-label={t('appUpdate.later')}
        data-testid="app-update-later"
      >
        <X size={15} />
      </button>
    </div>,
    document.body,
  )
}

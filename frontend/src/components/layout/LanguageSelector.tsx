import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Languages, ChevronDown, Check } from 'lucide-react'
import { LANGUAGES, switchLanguage } from '../../i18n'

/** Interfeys tili — header'da bitta tugma: to'rtta alohida tugma joy olib, header ekranga sig'may qolardi. */
export default function LanguageSelector() {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!ref.current) return
      if (!ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  // Ochilganda boshqa menyularga "yopil" signalini beramiz (o'zaro istisno)
  useEffect(() => {
    if (open) window.dispatchEvent(new CustomEvent('app:menu-open', { detail: 'language' }))
  }, [open])

  useEffect(() => {
    function onOtherOpen(e: Event) {
      if ((e as CustomEvent).detail !== 'language') setOpen(false)
    }
    window.addEventListener('app:menu-open', onOtherOpen)
    return () => window.removeEventListener('app:menu-open', onOtherOpen)
  }, [])

  const code = i18n.resolvedLanguage ?? i18n.language
  const current = LANGUAGES.find((l) => l.code === code)

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg border border-dark-border hover:border-dark-gold/40 hover:text-skin-base text-skin-muted transition-colors"
        title={t('app.language')}
        aria-label={t('app.language')}
        aria-expanded={open}
      >
        <Languages size={12} />
        <span>{current?.label ?? code.toUpperCase()}</span>
        <ChevronDown size={12} />
      </button>

      {open && (
        <div className="absolute right-0 mt-2 z-50 min-w-[11rem] bg-dark-card border border-dark-gold/25 rounded-xl shadow-[0_18px_50px_rgba(0,0,0,0.6),0_0_28px_rgba(200,160,80,0.10)] overflow-hidden">
          <span className="block h-0.5 bg-gradient-to-r from-transparent via-dark-gold/60 to-transparent" />
          <div className="px-3 py-2 border-b border-dark-border">
            <p className="text-[10px] uppercase tracking-wider text-skin-dark">{t('app.language')}</p>
          </div>
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => {
                setOpen(false)
                void switchLanguage(lang.code)
              }}
              className="w-full text-left px-3 py-2 text-sm flex items-center gap-2 hover:bg-dark-hover transition-colors"
            >
              <span className="w-6 text-[11px] font-mono text-skin-muted">{lang.label}</span>
              <span className="text-skin-base">{lang.name}</span>
              {lang.code === current?.code && <Check size={12} className="text-dark-gold ml-auto" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

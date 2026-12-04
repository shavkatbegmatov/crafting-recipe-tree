import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, ChevronRight, Copy, KeyRound, Plug, Trash2 } from 'lucide-react'
import { useCreateMarketToken, useMarketTokens, useRevokeMarketToken } from '../../hooks/useMarket'
import axios from 'axios'
import { getErrorMessage } from '../../utils/errorMessage'
import { intlLocale } from '../../utils/market'

/** Sayt manzili — recorder shu manzilga yuboradi (frontend API'ga qaysi manzil orqali chiqsa). */
function siteApiUrl(): string {
  const base = import.meta.env.VITE_API_BASE_URL as string | undefined
  return (base && base.trim()) || window.location.origin
}

/**
 * Admin uchun: market recorder'ini saytga ulash — token yaratish/bekor qilish va
 * kompyuterda bajariladigan buyruq. Token faqat yaratilgan paytda bir marta ko'rinadi.
 */
export default function MarketRecorderPanel({ defaultOpen }: { defaultOpen: boolean }) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(defaultOpen)
  const [name, setName] = useState('')
  const [created, setCreated] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const { data: tokens } = useMarketTokens(open)
  const create = useCreateMarketToken()
  const revoke = useRevokeMarketToken()

  const command = `python recorder.py site-config --url ${siteApiUrl()}`

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(() => setCopied(null), 1500)
    } catch {
      /* clipboard ruxsati yo'q — foydalanuvchi qo'lda nusxalaydi */
    }
  }

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    create.mutate(n, {
      onSuccess: (res) => {
        setCreated(res.token)
        setName('')
      },
    })
  }

  const fmt = (s: string | null) =>
    s ? new Date(s).toLocaleString(intlLocale(i18n.language)) : t('market.recorder.never')
  const createError = create.isError
    ? axios.isAxiosError(create.error) && create.error.response?.status === 409
      ? t('market.recorder.limit')
      : getErrorMessage(create.error)
    : null

  return (
    <div className="panel">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-4 py-3 text-sm text-skin-base hover:text-dark-gold transition-colors"
        aria-expanded={open}
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        <Plug size={14} className="text-dark-gold" />
        {t('market.recorder.title')}
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-dark-gold/10 text-dark-gold border border-dark-gold/30 ml-1">
          admin
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4 text-xs text-skin-muted">
          <p>{t('market.recorder.hint')}</p>

          <ol className="list-decimal pl-4 space-y-2">
            <li>{t('market.recorder.step1')}</li>
            <li>
              <span>{t('market.recorder.step2')}</span>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="flex-1 min-w-0 truncate font-mono text-[11px] text-skin-base bg-dark-bg border border-dark-border rounded px-2 py-1.5">
                  {command}
                </code>
                <button
                  type="button"
                  onClick={() => copy(command, 'cmd')}
                  className="shrink-0 p-1.5 rounded border border-dark-border hover:border-dark-gold/40 hover:text-dark-gold"
                  title={t('market.recorder.copy')}
                >
                  {copied === 'cmd' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </li>
            <li>{t('market.recorder.step3')}</li>
          </ol>

          <form onSubmit={onCreate} className="flex flex-wrap items-center gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={64}
              placeholder={t('market.recorder.namePlaceholder')}
              className="flex-1 min-w-[180px] bg-dark-bg border border-dark-border rounded-lg px-3 py-1.5 text-xs text-skin-base
                placeholder:text-skin-dark focus:outline-none focus:border-dark-gold/50"
            />
            <button
              type="submit"
              disabled={!name.trim() || create.isPending}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30
                hover:bg-dark-gold/25 disabled:opacity-40 transition-colors"
            >
              <KeyRound size={13} /> {t('market.recorder.create')}
            </button>
          </form>
          {createError && <p className="text-red-400">{createError}</p>}

          {created && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
              <p className="text-amber-300/90">{t('market.recorder.tokenOnce')}</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 min-w-0 break-all font-mono text-[11px] text-skin-base bg-dark-bg border border-dark-border rounded px-2 py-1.5">
                  {created}
                </code>
                <button
                  type="button"
                  onClick={() => copy(created, 'token')}
                  className="shrink-0 p-1.5 rounded border border-dark-border hover:border-dark-gold/40 hover:text-dark-gold"
                  title={t('market.recorder.copy')}
                >
                  {copied === 'token' ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
            </div>
          )}

          <div>
            <h3 className="text-skin-base mb-1.5">{t('market.recorder.tokens')}</h3>
            {!tokens || tokens.length === 0 ? (
              <p className="text-skin-dark">{t('market.recorder.noTokens')}</p>
            ) : (
              <ul className="divide-y divide-dark-border/60 border border-dark-border rounded-lg">
                {tokens.map((tk) => (
                  <li key={tk.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 ${tk.revokedAt ? 'opacity-50' : ''}`}>
                    <span className="text-skin-base">{tk.name}</span>
                    <code className="font-mono text-[11px]">{tk.prefix}…</code>
                    <span>{t('market.recorder.lastUsed')}: {fmt(tk.lastUsedAt)}</span>
                    {tk.revokedAt ? (
                      <span className="ml-auto">{t('market.recorder.revoked')}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(t('market.recorder.revokeConfirm', { name: tk.name }))) revoke.mutate(tk.id)
                        }}
                        className="ml-auto flex items-center gap-1 text-red-400/80 hover:text-red-400"
                      >
                        <Trash2 size={12} /> {t('market.recorder.revoke')}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

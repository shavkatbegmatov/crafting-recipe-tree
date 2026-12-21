import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Check, ChevronDown, ChevronRight, Copy, Download, KeyRound, Plug, Trash2, Users } from 'lucide-react'
import axios from 'axios'
import { useCreateMarketToken, useMarketRecorders, useMarketTokens, useRevokeMarketToken } from '../../hooks/useMarket'
import { RECORDER_ZIP_URL, type MarketRecorder } from '../../api/market'
import type { RecorderHealth } from '../../api/recorderHealth'
import { getErrorMessage } from '../../utils/errorMessage'
import { intlLocale, relativeTime } from '../../utils/market'
import TelegramConnect from './TelegramConnect'

const HEALTH_STYLE: Record<RecorderHealth['status'], string> = {
  online: 'border-emerald-500/40 text-emerald-400',
  idle: 'border-dark-border text-skin-muted',
  no_traffic: 'border-amber-500/40 text-amber-400',
  offline: 'border-dark-border text-skin-dark',
}

/**
 * Recorder holati (har daqiqadagi heartbeat'dan): ishlayapti, o'yinni kutyapti, o'yin ochiq,
 * lekin trafikni ko'rmayapti yoki aloqada emas. Batafsili — `title` da.
 */
function HealthBadge({ health, locale }: { health: RecorderHealth; locale: string }) {
  const { t } = useTranslation()
  const ago = (iso: string | null) => (iso ? relativeTime(iso, locale) : t('market.recorder.health.noPackets'))
  const detail = health.status === 'offline'
    ? t('market.recorder.health.lastSignal', { ago: ago(health.heartbeatAt) })
    : t('market.recorder.health.lastPacket', { ago: ago(health.lastPacketAt) })
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${HEALTH_STYLE[health.status]}`}
      title={`${t(`market.recorder.health.hint_${health.status}`)} · ${detail}`}
      data-testid="recorder-health"
      data-status={health.status}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {t(`market.recorder.health.${health.status}`)}
    </span>
  )
}

/** Sayt manzili — recorder shu manzilga yuboradi (frontend API'ga qaysi manzil orqali chiqsa). */
function siteApiUrl(): string {
  const base = import.meta.env.VITE_API_BASE_URL as string | undefined
  return (base && base.trim()) || window.location.origin
}

interface Props {
  defaultOpen: boolean
  /** Token yaratib, ma'lumot yubora oladimi (admin yoki admin ruxsat bergan foydalanuvchi) */
  canRecord: boolean
  isAdmin: boolean
  username?: string
}

/**
 * Market recorder'ini saytga ulash. Ruxsati bor foydalanuvchi recorder ZIP'ini yuklab oladi, token
 * yaratadi va `setup.bat` bilan o'rnatadi; ruxsati yo'q — nima uchun kerakligi va kimdan so'rashni
 * ko'radi. Admin qo'shimcha ravishda kim ma'lumot yuborayotganini ko'radi.
 */
export default function MarketRecorderPanel({ defaultOpen, canRecord, isAdmin, username }: Props) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(defaultOpen)
  const [name, setName] = useState('')
  const [created, setCreated] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const { data: tokens } = useMarketTokens(open && canRecord)
  const recorders = useMarketRecorders(open && isAdmin)
  const create = useCreateMarketToken()
  const revoke = useRevokeMarketToken()
  const locale = intlLocale(i18n.language)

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
    s ? new Date(s).toLocaleString(locale) : t('market.recorder.never')
  const createStatus = axios.isAxiosError(create.error) ? create.error.response?.status : undefined
  const createError = create.isError
    ? createStatus === 409
      ? t('market.recorder.limit')
      : createStatus === 403
        ? t('market.recorder.forbidden')
        : getErrorMessage(create.error)
    : null

  const copyButton = (text: string, key: string) => (
    <button
      type="button"
      onClick={() => copy(text, key)}
      className="shrink-0 p-1.5 rounded border border-dark-border hover:border-dark-gold/40 hover:text-dark-gold"
      title={t('market.recorder.copy')}
    >
      {copied === key ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )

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
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-4 text-xs text-skin-muted">
          <p>{t('market.recorder.hint')}</p>

          {!canRecord ? (
            <p className="rounded-lg border border-dark-border bg-dark-bg/50 px-3 py-2 text-skin-base" data-testid="recorder-no-access">
              {t('market.recorder.noAccess', { username: username ?? '' })}
            </p>
          ) : (
            <>
              <ol className="list-decimal pl-4 space-y-2">
                <li>
                  <span>{t('market.recorder.step1')}</span>
                  <div className="mt-1.5">
                    <a
                      href={RECORDER_ZIP_URL}
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-dark-gold/15 text-dark-gold border border-dark-gold/30
                        hover:bg-dark-gold/25 transition-colors"
                    >
                      <Download size={13} /> {t('market.recorder.download')}
                    </a>
                  </div>
                </li>
                <li>{t('market.recorder.step2')}</li>
                <li>{t('market.recorder.step3')}</li>
                <li>{t('market.recorder.step4')}</li>
              </ol>

              <details className="group">
                <summary className="cursor-pointer select-none hover:text-skin-base">{t('market.recorder.manual')}</summary>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate font-mono text-[11px] text-skin-base bg-dark-bg border border-dark-border rounded px-2 py-1.5">
                    {command}
                  </code>
                  {copyButton(command, 'cmd')}
                </div>
              </details>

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
                    {copyButton(created, 'token')}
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
                        {!tk.revokedAt && tk.health && <HealthBadge health={tk.health} locale={locale} />}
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
                {tokens && tokens.some((tk) => !tk.revokedAt) && (
                  <div className="mt-1.5 space-y-1.5">
                    <p className="text-skin-dark">{t('market.recorder.health.alertHint')}</p>
                    <TelegramConnect compact type="RECORDER_ALERT" />
                  </div>
                )}
              </div>
            </>
          )}

          {isAdmin && (
            <RecordersList
              rows={recorders.data}
              loading={recorders.isLoading}
              failed={recorders.isError}
              locale={locale}
            />
          )}
        </div>
      )}
    </div>
  )
}

/** Admin: kim market ma'lumotini yuboradi — oxirgi 7 kun. */
function RecordersList({ rows, loading, failed, locale }: {
  rows: MarketRecorder[] | undefined
  loading: boolean
  failed: boolean
  locale: string
}) {
  const { t } = useTranslation()
  return (
    <div data-testid="recorders">
      <h3 className="text-skin-base mb-1 flex items-center gap-1.5">
        <Users size={13} className="text-dark-gold" />
        {t('market.recorder.recorders.title')}
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-dark-gold/10 text-dark-gold border border-dark-gold/30">admin</span>
      </h3>
      <p className="mb-1.5">
        {t('market.recorder.recorders.hint')}{' '}
        <Link to="/admin/users" className="text-dark-gold hover:underline">{t('market.recorder.recorders.usersLink')}</Link>
      </p>
      {failed ? (
        <p className="text-red-400">{t('common.loadFailed')}</p>
      ) : loading ? null : !rows || rows.length === 0 ? (
        <p className="text-skin-dark">{t('market.recorder.recorders.empty')}</p>
      ) : (
        <ul className="divide-y divide-dark-border/60 border border-dark-border rounded-lg">
          {rows.map((r) => {
            const admin = r.role === 'ADMIN' || r.role === 'SUPER_ADMIN'
            return (
              <li key={r.userId} className={`px-3 py-2 space-y-0.5 ${r.canRecord ? '' : 'opacity-60'}`}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-skin-base">{r.displayName || r.username}</span>
                  {r.displayName && <span className="font-mono text-[11px]">@{r.username}</span>}
                  {admin && <span className="text-[10px] text-dark-gold">{t('market.recorder.recorders.admin')}</span>}
                  {!r.enabled ? (
                    <span className="text-[10px] text-red-400">{t('market.recorder.recorders.blocked')}</span>
                  ) : !r.canRecord && (
                    <span className="text-[10px] text-amber-400">{t('market.recorder.recorders.noAccess')}</span>
                  )}
                  <span className="ml-auto" title={r.lastSnapshotAt ? new Date(r.lastSnapshotAt).toLocaleString(locale) : undefined}>
                    {r.lastSnapshotAt
                      ? t('market.recorder.recorders.lastSent', { ago: relativeTime(r.lastSnapshotAt, locale) })
                      : t('market.recorder.recorders.never')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-3 text-[11px]">
                  <span>{t('market.recorder.recorders.snapshots', { count: r.snapshots })}</span>
                  <span>{t('market.recorder.recorders.tokens', { count: r.activeTokens })}</span>
                  {r.hubs.length > 0 && <span className="text-skin-dark">{r.hubs.join(' · ')}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

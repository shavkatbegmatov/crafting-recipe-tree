import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import axios from 'axios'
import { Send } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import {
  createTelegramLink,
  sendTelegramTest,
  setTelegramLang,
  unlinkTelegram,
  type TelegramStatus,
} from '../../api/telegram'
import { TELEGRAM_KEY, useTelegramStatus } from '../../hooks/useTelegram'
import { toast } from '../../utils/toast'

const LANGS = ['ru', 'uz', 'uz-cyr', 'en']
/** Ulash havolasining amal qilish muddati (backend bilan bir xil) — shundan keyin kutish to'xtaydi. */
const LINK_TTL_MS = 15 * 60_000

/**
 * Akkauntni Telegram botga ulash — saytning barcha bildirishnomalari (narx, chatdagi eslatish,
 * admin arizalari) u yerga ham keladi. Serverda bot sozlanmagan bo'lsa (enabled=false)
 * yoki foydalanuvchi kirmagan bo'lsa — hech narsa chiqmaydi.
 *
 * compact — item sahifasidagi narx shartlari ostida: faqat holat yoki ulash tugmasi;
 * to'liq ko'rinish (Bozor sahifasidagi "Mening shartlarim" va profil menyusidagi
 * {@code TelegramSection}) — sinov xabari va uzish ham.
 *
 * type — panel qaysi bildirishnoma turiga tegishli (masalan, PRICE_ALERT): foydalanuvchi uni
 * profil menyusida Telegram uchun o'chirgan bo'lsa, "ulangan" yonida shu haqda ogohlantiriladi.
 *
 * Xatolar (axios) global mutation toast'iga tushmasligi uchun API to'g'ridan-to'g'ri chaqiriladi —
 * backend xabarlari inglizcha, foydalanuvchiga o'z tilidagi matn ko'rsatiladi.
 */
export default function TelegramConnect({ compact = false, className = '', type }: {
  compact?: boolean
  className?: string
  type?: string
}) {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const qc = useQueryClient()
  const [waitUrl, setWaitUrl] = useState<string | null>(null)
  const [busy, setBusy] = useState<null | 'link' | 'test' | 'unlink'>(null)
  const { data: status } = useTelegramStatus(!!user, waitUrl != null)
  const lang = LANGS.includes(i18n.language) ? i18n.language : 'ru'

  // Kutish: botda «Start» bosilgach status linked=true bo'ladi; havola muddati o'tsa kutish to'xtaydi
  useEffect(() => {
    if (!waitUrl) return
    if (status?.linked) {
      setWaitUrl(null)
      toast.success(t('telegram.linkedToast'))
      return
    }
    const timer = setTimeout(() => setWaitUrl(null), LINK_TTL_MS)
    return () => clearTimeout(timer)
  }, [waitUrl, status?.linked, t])

  // Sayt tili o'zgarsa — bot xabarlari ham shu tilda (bir tilga bir marta urinish)
  const syncedLang = useRef<string | null>(null)
  useEffect(() => {
    if (!status?.linked || status.lang === lang || syncedLang.current === lang) return
    syncedLang.current = lang
    setTelegramLang(lang)
      .then((s) => qc.setQueryData(TELEGRAM_KEY, s))
      .catch(() => { /* keyingi safar qayta urinadi; xabar tili muhim emas */ })
  }, [status?.linked, status?.lang, lang, qc])

  if (!user || !status?.enabled) return null

  const connect = async () => {
    // Popup bloklanmasligi uchun oyna bosish paytida sinxron ochiladi, manzil havola kelgach beriladi
    const win = window.open('', '_blank')
    if (win) win.opener = null
    setBusy('link')
    try {
      const { url } = await createTelegramLink(lang)
      if (win) win.location.href = url
      setWaitUrl(url)
    } catch {
      win?.close()
      toast.error(t('telegram.error'))
    } finally {
      setBusy(null)
    }
  }

  const test = async () => {
    setBusy('test')
    try {
      await sendTelegramTest()
      toast.success(t('telegram.testSent'))
    } catch (e) {
      const code = axios.isAxiosError(e) ? e.response?.status : undefined
      if (code === 410 || code === 404) {
        // Bot bloklangan (server bog'lanishni o'chirdi) yoki boshqa joyda uzilgan
        toast.error(t('telegram.blocked'))
        qc.invalidateQueries({ queryKey: TELEGRAM_KEY })
      } else {
        toast.error(t('telegram.error'))
      }
    } finally {
      setBusy(null)
    }
  }

  const unlink = async () => {
    setBusy('unlink')
    try {
      await unlinkTelegram()
      qc.setQueryData<TelegramStatus>(TELEGRAM_KEY, {
        ...status, linked: false, username: null, firstName: null, lang: null, linkedAt: null,
      })
      toast.success(t('telegram.disconnected'))
    } catch {
      toast.error(t('telegram.error'))
    } finally {
      setBusy(null)
    }
  }

  const btn = 'text-[11px] text-skin-muted hover:text-dark-gold disabled:opacity-50'
  const who = status.username ? `@${status.username}` : status.firstName
  const mutedHere = type != null && (status.mutedTypes ?? []).includes(type)

  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] ${className}`} data-testid="telegram-connect">
      {status.linked ? (
        <>
          <span className="inline-flex items-center gap-1 text-skin-muted">
            <Send size={12} className="text-sky-400" aria-hidden="true" />
            {t('telegram.linked')}
            {who && <span className="text-skin-dark">· {who}</span>}
          </span>
          {mutedHere && (
            <span className="text-amber-400" data-testid="telegram-muted-here">{t('telegram.mutedHere')}</span>
          )}
          {!compact && (
            <>
              <button type="button" onClick={test} disabled={busy != null} className={btn}>
                {t('telegram.test')}
              </button>
              <button
                type="button"
                onClick={unlink}
                disabled={busy != null}
                className="text-[11px] text-skin-dark hover:text-red-400 disabled:opacity-50"
              >
                {t('telegram.disconnect')}
              </button>
            </>
          )}
        </>
      ) : waitUrl ? (
        <span className="text-skin-muted" role="status">
          <Send size={12} className="inline text-sky-400 mr-1 align-[-2px]" aria-hidden="true" />
          {t('telegram.waiting')}{' '}
          <a href={waitUrl} target="_blank" rel="noopener noreferrer" className="text-dark-gold hover:underline">
            {t('telegram.openTelegram')}
          </a>
        </span>
      ) : (
        <>
          <button type="button" onClick={connect} disabled={busy != null} className={`${btn} inline-flex items-center gap-1`}>
            <Send size={12} aria-hidden="true" />
            {t('telegram.connect')}
          </button>
          <span className="text-[10px] text-skin-dark">{t('telegram.connectHint')}</span>
        </>
      )}
    </div>
  )
}

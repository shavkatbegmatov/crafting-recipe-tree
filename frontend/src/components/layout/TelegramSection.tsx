import { useTranslation } from 'react-i18next'
import { Send } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useTelegramStatus } from '../../hooks/useTelegram'
import TelegramConnect from '../market/TelegramConnect'
import TelegramImageMode from './TelegramImageMode'
import TelegramTypes from './TelegramTypes'

/**
 * Profil menyusidagi Telegram bo'limi: ulash, sinov xabari, uzish va ulangach — qaysi turlar
 * yuborilishi ({@code TelegramTypes}). Narx sharti bo'lmagan foydalanuvchi ham (masalan, chatdagi
 * eslatish yoki admin arizalari uchun) akkauntni botga shu yerdan ulaydi — sukut bo'yicha
 * saytning barcha bildirishnomalari Telegram'ga ham ketadi.
 *
 * Serverda bot sozlanmagan bo'lsa bo'lim sarlavhasi va ajratgichi bilan birga umuman chiqmaydi.
 * Menyu ochiq paytdagina render qilinadi, shuning uchun holat so'rovi har sahifa yuklanishida
 * ketmaydi (so'rov kalit bo'yicha TelegramConnect bilan umumiy).
 */
export default function TelegramSection() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { data: status } = useTelegramStatus(!!user)

  if (!user || !status?.enabled) return null

  return (
    <>
      <div className="px-4 py-2.5" data-testid="telegram-section">
        <span className="flex items-center gap-1 text-[10px] font-medium text-skin-muted uppercase tracking-wider mb-2">
          <Send className="w-3 h-3" aria-hidden="true" />
          {t('telegram.sectionTitle')}
        </span>
        <TelegramConnect />
        {status.linked && <TelegramImageMode status={status} />}
        {status.linked && <TelegramTypes status={status} />}
      </div>
      <div className="h-px bg-dark-border mx-3 my-1.5" />
    </>
  )
}

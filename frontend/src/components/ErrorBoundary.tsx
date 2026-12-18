import { Component, type ErrorInfo, type ReactNode } from 'react'
import i18n from '../i18n'
import { isStaleChunkError, tryReloadForStaleChunk } from '../utils/staleChunk'

interface Props {
  children: ReactNode
  /** Xato faqat sahifa qismida ko'rsatiladi (header va menyu ishlayveradi); sukut — butun ekran */
  inline?: boolean
  /** Qiymati o'zgarsa (masalan, boshqa sahifaga o'tilganda) xato holati tozalanadi */
  resetKey?: unknown
}

interface State {
  hasError: boolean
  /** Deploy'dan keyin eski build fayli topilmadi — sahifa qayta yuklanmoqda */
  updating: boolean
}

/**
 * Render paytidagi kutilmagan xatoni ushlaydi va butun ilova "oq ekran" bo'lib qolishini
 * oldini oladi — o'rniga tiklash tugmasi bilan zaxira UI ko'rsatadi.
 *
 * Deploy'dan keyin ochiq qolgan tabda lazy sahifa fayli topilmasa, xato o'rniga sahifa bir
 * marta avtomatik qayta yuklanadi (utils/staleChunk.ts).
 *
 * Ilova ikki qavatda o'raladi: butun ilova (main.tsx) va Layout ichidagi sahifa (`inline`) —
 * sahifa yoki uning chunk'i yiqilsa, header va menyu qoladi, boshqa sahifaga o'tish mumkin.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, updating: false }

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, updating: isStaleChunkError(error) }
  }

  componentDidUpdate(prev: Props) {
    if (this.state.hasError && !Object.is(prev.resetKey, this.props.resetKey)) {
      this.setState({ hasError: false, updating: false })
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isStaleChunkError(error)) {
      // Qayta yuklash boshlandi — xato emas, sayt yangilangan. Yaqinda urinilgan bo'lsa,
      // oddiy xato oynasi ko'rsatiladi (qayta yuklash sikli bo'lmasin).
      if (tryReloadForStaleChunk()) return
      this.setState({ updating: false })
    }
    // Diagnostika uchun konsolga — kelajakda bu yerda Sentry kabi xizmatga yuborilishi mumkin.
    console.error('ErrorBoundary ushladi:', error, info)
  }

  render() {
    const frame = this.props.inline
      ? 'flex items-center justify-center py-20 px-4'
      : 'min-h-screen flex items-center justify-center bg-dark-bg px-4'
    if (this.state.hasError && this.state.updating) {
      return (
        <div className={frame}>
          <p className="text-sm text-skin-muted" role="status">{i18n.t('errorBoundary.updating')}</p>
        </div>
      )
    }
    if (this.state.hasError) {
      return (
        <div className={frame}>
          <div className="text-center max-w-md">
            <h1 className="text-lg font-semibold text-skin-base mb-2">
              {i18n.t('errorBoundary.title')}
            </h1>
            <p className="text-sm text-skin-muted mb-5">{i18n.t('errorBoundary.message')}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 text-sm px-4 py-2 rounded-lg
                bg-dark-gold/20 text-dark-gold border border-dark-gold/40 hover:bg-dark-gold/30 transition-colors"
            >
              {i18n.t('errorBoundary.reload')}
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider, QueryCache, MutationCache } from '@tanstack/react-query'
import { LazyMotion } from 'framer-motion'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import ToastContainer from './components/ui/ToastContainer'
import AppUpdateNotice from './components/ui/AppUpdateNotice'
import { toast } from './utils/toast'
import { getErrorMessage } from './utils/errorMessage'
import { installStaleChunkReload } from './utils/staleChunk'
import { i18nReady } from './i18n'
import './index.css'

// Animatsiya funksiyalari alohida chunk'da (utils/motionFeatures.ts) — asosiy bundle'da faqat `m` qoladi
const loadMotionFeatures = () => import('./utils/motionFeatures').then((mod) => mod.default)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      retry: 1,
    },
  },
  // Global zaxira xato boshqaruvi — har bir sahifa o'zi ham inline xatoni ko'rsatishi mumkin,
  // lekin hech narsa "jimgina" yo'qolmaydi.
  queryCache: new QueryCache({
    onError: (error) => toast.error(getErrorMessage(error)),
  }),
  mutationCache: new MutationCache({
    onError: (error) => toast.error(getErrorMessage(error)),
  }),
})

// Deploy'dan keyin ochiq qolgan tabda eski build fayli topilmasa — sahifani bir marta qayta yuklash
installStaleChunkReload()

// Tanlangan til fayli yuklanmaguncha render qilmaymiz — aks holda bir lahza tarjima kalitlari ko'rinadi
i18nReady.then(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <LazyMotion features={loadMotionFeatures} strict>
          <QueryClientProvider client={queryClient}>
            <BrowserRouter>
              <App />
            </BrowserRouter>
            <ToastContainer />
            {/* Ochiq tab eski build'da qolib ketmasin: serverda yangi versiya chiqsa — yangilashni taklif qiladi */}
            <AppUpdateNotice />
          </QueryClientProvider>
        </LazyMotion>
      </ErrorBoundary>
    </React.StrictMode>,
  )
})

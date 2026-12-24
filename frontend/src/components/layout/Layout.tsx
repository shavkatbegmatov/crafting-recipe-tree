import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Header from './Header'
import Sidebar from './Sidebar'
import LazyCommandPalette from './LazyCommandPalette'
import ChatButton from '../chat/ChatButton'
import ErrorBoundary from '../ErrorBoundary'
import { useAuth } from '../../contexts/AuthContext'
import Spinner from '../ui/Spinner'
import WelcomePage from '../../pages/WelcomePage'

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const { user, isLoading, isReconnecting } = useAuth()
  const { t } = useTranslation()
  const location = useLocation()

  if (!isLoading && !user && location.pathname !== '/') {
    return <Navigate to="/" replace />
  }

  const singleScroll = !isLoading && !!user

  return (
    <div className={`flex flex-col bg-dark-bg ${singleScroll ? 'min-h-[100dvh]' : 'h-[100dvh] overflow-hidden'}`}>
      <Header
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        onOpenSearch={() => setPaletteOpen(true)}
      />
      {isLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
          <Spinner className="h-8 w-8" />
          {isReconnecting && (
            <p role="alert" className="text-center text-sm text-skin-muted">{t('auth.reconnecting')}</p>
          )}
        </div>
      ) : user ? (
        <>
          <div className="flex flex-1 min-w-0">
            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
            <main
              className={`flex-1 min-w-0 p-6 transition-[margin] duration-300 ease-out ${
                chatOpen ? 'lg:mr-96' : ''
              }`}
            >
              {/* Sahifa chunk'i yuklanayotganda yoki yiqilsa — faqat shu qism o'zgaradi, header va menyu qoladi */}
              <ErrorBoundary inline resetKey={location.pathname}>
                <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </main>
          </div>
          <ChatButton open={chatOpen} onOpen={() => setChatOpen(true)} onClose={() => setChatOpen(false)} />
          <LazyCommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        </>
      ) : (
        <main className="flex-1 overflow-y-auto xl:overflow-hidden">
          <WelcomePage />
        </main>
      )}
    </div>
  )
}

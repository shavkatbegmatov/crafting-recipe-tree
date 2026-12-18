/// <reference types="vitest/config" />
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backendUrl = env.VITE_API_URL || 'http://localhost:8080'
  const devPort = Number(env.VITE_DEV_PORT) || 5173

  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          // Kam o'zgaradigan kutubxonalar alohida chunk'larda: deploydan keyin ham brauzer keshidan
          // olinadi, qayta yuklanadigani faqat ilova kodi. Bu yerga faqat ilova ochilishida baribir
          // kerak bo'ladigan kutubxonalarni qo'shing — sahifaga xoslari o'sha sahifa chunk'ida qolsin.
          manualChunks: {
            react: ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'react-router-dom'],
            vendor: [
              '@tanstack/react-query',
              'axios',
              'i18next',
              'react-i18next',
              'i18next-browser-languagedetector',
            ],
          },
        },
      },
    },
    server: {
      port: devPort,
      host: '0.0.0.0',
      proxy: {
        '/api': backendUrl,
        '/uploads': backendUrl,
        '/ws': {
          target: backendUrl,
          ws: true,
        },
      }
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      setupFiles: ['./src/test/setup.ts'],
    },
  }
})

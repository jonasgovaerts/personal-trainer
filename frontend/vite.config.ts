import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// One Vite project, three apps. APP selects which one is served or built:
//   APP=food npm run dev   ->  apps/food on :5174, /api + /auth proxied to the food service
//   APP=coach npm run build ->  dist/coach
const APPS = {
  core: { port: 5173, api: 'http://localhost:8081' },
  food: { port: 5174, api: 'http://localhost:8082' },
  coach: { port: 5175, api: 'http://localhost:8083' },
} as const

type AppName = keyof typeof APPS

const app = (process.env.APP ?? 'core') as AppName
if (!(app in APPS)) {
  throw new Error(`Unknown APP "${app}", expected one of ${Object.keys(APPS).join(', ')}`)
}

export default defineConfig({
  root: fileURLToPath(new URL(`./apps/${app}`, import.meta.url)),
  envDir: fileURLToPath(new URL('.', import.meta.url)),
  // Per-app static files: favicon, home-screen icons and web app manifest.
  publicDir: fileURLToPath(new URL(`./apps/${app}/public`, import.meta.url)),
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./shared', import.meta.url)),
    },
  },
  css: {
    postcss: fileURLToPath(new URL('.', import.meta.url)),
  },
  build: {
    outDir: fileURLToPath(new URL(`./dist/${app}`, import.meta.url)),
    emptyOutDir: true,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Libraries every page needs get their own long-lived chunks, so a new
        // app build does not make browsers download them again. Page-specific
        // libraries (recharts, jspdf, the barcode scanner) stay with the lazy
        // chunks that use them.
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return undefined
          if (/\/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run\/router)\//.test(id)) return 'vendor-react'
          if (/\/node_modules\/(framer-motion|motion-dom|motion-utils)\//.test(id)) return 'vendor-motion'
          if (/\/node_modules\/(i18next|react-i18next)\//.test(id)) return 'vendor-i18n'
          return undefined
        },
      },
    },
  },
  server: {
    port: APPS[app].port,
    strictPort: true,
    proxy: {
      '/api': APPS[app].api,
      '/auth': APPS[app].api,
    },
  },
})

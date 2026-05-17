/// <reference types="vitest" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import type { ServerOptions } from 'https'

const ALLOWED_HOSTS = [
  'ticket.aquariodeubatuba.com.br',
  'api-ticket.aquariodeubatuba.com.br',
  '192.168.10.20',
  'localhost',
  '127.0.0.1',
]

function resolveHttps(): true | ServerOptions | undefined {
  const enabled = String(process.env.VITE_HTTPS || '').trim().toLowerCase() === 'true'
  if (!enabled) return undefined

  const pfxPath = String(process.env.VITE_HTTPS_PFX || '').trim()
  const pfxPassphrase = String(process.env.VITE_HTTPS_PFX_PASSPHRASE || '').trim()
  if (pfxPath) {
    const pfx = fs.readFileSync(path.resolve(pfxPath))
    return pfxPassphrase ? { pfx, passphrase: pfxPassphrase } : { pfx }
  }

  const certPath = String(process.env.VITE_HTTPS_CERT || '').trim()
  const keyPath = String(process.env.VITE_HTTPS_KEY || '').trim()

  if (certPath && keyPath) {
    const cert = fs.readFileSync(path.resolve(certPath))
    const key = fs.readFileSync(path.resolve(keyPath))
    return { key, cert }
  }

  return true
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('/node_modules/react-router') || id.includes('/node_modules/@remix-run/')) return 'vendor-router'
          if (id.includes('/node_modules/@tanstack/react-query')) return 'vendor-query'
          if (id.includes('/node_modules/socket.io-client') || id.includes('/node_modules/engine.io-client')) return 'vendor-socket'
          if (
            id.includes('/node_modules/react-hotkeys-hook') ||
            id.includes('/node_modules/react-to-print')
          ) return 'vendor-ui-utils'
          if (id.includes('recharts')) return 'vendor-charts'
          if (id.includes('/node_modules/qrcode') || id.includes('/node_modules/qrcode.react') || id.includes('/node_modules/jsqr')) return 'vendor-reports'
          return 'vendor'
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: ALLOWED_HOSTS,
    // vitest/config types narrow https to ServerOptions, but Vite runtime accepts `true`.
    https: resolveHttps() as unknown as ServerOptions,
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
        ws: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
      '/socket.io': {
        target: process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: ALLOWED_HOSTS,
    https: resolveHttps() as unknown as ServerOptions,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
})

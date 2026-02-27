/// <reference types="vitest" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import type { ServerOptions } from 'https'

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
  server: {
    host: '0.0.0.0',
    port: 5173,
    // vitest/config types narrow https to ServerOptions, but Vite runtime accepts `true`.
    https: resolveHttps() as any,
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
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
})

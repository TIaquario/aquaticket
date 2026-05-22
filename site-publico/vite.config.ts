import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const APP_BUILD_ID = new Date().toISOString()

const ALLOWED_HOSTS = [
  'ticket.aquariodeubatuba.com.br',
  'api-ticket.aquariodeubatuba.com.br',
  '192.168.10.20',
  'localhost',
  '127.0.0.1',
]

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_BUILD_ID),
  },
  server: {
    port: 5174,
    host: true,
    allowedHosts: ALLOWED_HOSTS,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  preview: {
    port: 5174,
    host: true,
    allowedHosts: ALLOWED_HOSTS,
  },
})

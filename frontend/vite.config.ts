import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
const backend = process.env.VITE_PROXY_TARGET || 'http://localhost:8000'
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/health': { target: backend, changeOrigin: true }
    }
  }
})

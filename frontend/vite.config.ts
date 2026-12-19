import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The API lives on the same origin under /api (single Cloud Run service).
// In local development Vite forwards /api to the backend on :8000, and /cad to the
// DWG-to-PDF service (services/cad) on :8090.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8000', '/cad': 'http://localhost:8090' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // Stylesheets stay off, except `?raw` imports: a test may read a rule as text.
    css: { include: [/\.css\?raw$/] },
    // Form tests with user-event pass in about 2 s alone but went over the 5 s default on a loaded machine.
    testTimeout: 15000,
  },
})

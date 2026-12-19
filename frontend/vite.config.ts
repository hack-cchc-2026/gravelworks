import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { localPackPlugin } from './vite/localPack.ts'
import { swManifestPlugin } from './vite/swManifest.ts'

// The API lives on the same origin under /api (single Cloud Run service).
// In local development Vite forwards /api to the backend on :8000, and /cad to the
// DWG-to-PDF service (services/cad) on :8090.
export default defineConfig(({ command, mode }) => {
  // GW_LOCAL_PACK: folder outside the repo with extra sample projects, dev server only.
  // It comes from the shell or from a git-ignored `.env.local`; it never reaches the client.
  const { GW_LOCAL_PACK } = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), localPackPlugin(command, GW_LOCAL_PACK), swManifestPlugin()],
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
  }
})

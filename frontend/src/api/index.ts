import type { ApiClient } from './client';
import { createHttpClient } from './http';
import { createMockClient } from './mock';
import { fetchLocalPack } from './mockLocalPack';

export type { ApiClient, TakeoffScope, UploadProgress } from './client';
export { ApiError, errorMessage } from './errors';
export * from './types';

/** True when the app runs against the in-memory simulation (`npm run dev:mock`). */
export const IS_MOCK = import.meta.env.VITE_API_MOCK === '1';

/**
 * `import.meta.env` is read here directly so Vite replaces it at build time
 * and the simulation is dropped from a production bundle.
 */
export function createApiClient(): ApiClient {
  if (import.meta.env.VITE_API_MOCK === '1') {
    // Dev server only: `npm run dev:mock:local` may hand out extra sample projects from a folder outside the repo.
    // The DEV check makes Vite drop the request (and its URL) from any build.
    const localPack = import.meta.env.DEV ? fetchLocalPack() : undefined;
    // Two companies, so the company selector and the read-only role can be tried (spec 014).
    const org = {
      organizations: [
        { id: 'org-inicial', name: 'Empresa inicial', role: 'owner' as const },
        { id: 'org-demo-lectura', name: 'Constructora de prueba', role: 'viewer' as const },
      ],
    };
    return createMockClient({ seed: true, studies: true, condominium: true, delayMs: 180, assistantStepMs: 250, localPack, org });
  }
  return createHttpClient();
}

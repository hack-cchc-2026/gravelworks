import type { ApiClient } from './client';
import { createHttpClient } from './http';
import { createMockClient } from './mock';

export type { ApiClient, UploadProgress } from './client';
export { ApiError, errorMessage } from './errors';
export * from './types';

/** True when the app runs against the in-memory simulation (`npm run dev:mock`). */
export const IS_MOCK = import.meta.env.VITE_API_MOCK === '1';

/**
 * `import.meta.env` is read here directly so Vite replaces it at build time
 * and the simulation is dropped from a production bundle.
 */
export function createApiClient(): ApiClient {
  if (import.meta.env.VITE_API_MOCK === '1') return createMockClient({ seed: true, delayMs: 180, assistantStepMs: 250 });
  return createHttpClient();
}

import '@fontsource-variable/inter';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createApiClient } from './api';
import { App } from './app/App';
import { listenForStaleChunks } from './app/chunkReload';
import { listenForBrowserErrors } from './app/browserErrors';
import { listenForInstallPrompt } from './pwa/install';
import { registerServiceWorker } from './pwa/register';
import './styles/base.css';

// The simulated API starts with a sample building: its aclaraciones are in the browser, so they are put there before
// the first screen. In a real build the variable is not set and this branch (and the sample) is left out.
async function start() {
  // Read here directly, like in api/index.ts, so Vite drops the branch from a production bundle.
  if (import.meta.env.VITE_API_MOCK === '1') (await import('./pendientes/aclaraciones/ejemplo')).seedAclaracionesEjemplo();
  if (import.meta.env.VITE_API_MOCK === '1') (await import('./inmobiliaria/ejemplo')).seedInmobiliariaEjemplo();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App client={createApiClient()} />
    </StrictMode>,
  );
}

// Capture runtime errors before starting the application.
listenForBrowserErrors();
// The install offer arrives early and once, so it is caught before the first screen. The worker only registers in a
// production build (never in vite dev).
listenForInstallPrompt();
// After a deploy, a lazy screen of the old build reloads the page once instead of breaking it.
listenForStaleChunks();
void registerServiceWorker();
void start();

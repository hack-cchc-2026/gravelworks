import { createCadServer } from './server.js';

// Reads services/cad/.env (ignored by git) if it exists; real environment variables win.
try {
  process.loadEnvFile(new URL('../.env', import.meta.url));
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const port = Number(process.env.PORT ?? 8090);
// Local only by default: the Vite dev server proxies /cad here.
const host = process.env.HOST ?? '127.0.0.1';

const server = createCadServer();
server.listen(port, host, () => {
  const configured = Boolean(process.env.APS_CLIENT_ID && process.env.APS_CLIENT_SECRET);
  console.log(`Servicio CAD en http://${host}:${port}/cad/dwg-to-pdf`);
  if (!configured) console.warn('Faltan APS_CLIENT_ID y APS_CLIENT_SECRET: el servicio responderá 503 hasta que los definas en services/cad/.env.');
});

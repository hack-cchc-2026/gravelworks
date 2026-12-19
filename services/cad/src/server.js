import { createServer } from 'node:http';
import { ApsError, createApsClient } from './aps.js';

export const MAX_DWG_BYTES = 200 * 1024 * 1024;
const ROUTE = '/cad/dwg-to-pdf';

/** A DWG starts with its version tag: "AC" and four digits (AC1032 is AutoCAD 2018). */
function looksLikeDwg(bytes) {
  return bytes.length > 6 && bytes.subarray(0, 2).toString('latin1') === 'AC' && /^\d{4}$/.test(bytes.subarray(2, 6).toString('latin1'));
}

function send(response, status, body, headers = {}) {
  const isBuffer = Buffer.isBuffer(body);
  response.writeHead(status, {
    'Content-Type': isBuffer ? 'application/pdf' : 'application/json; charset=utf-8',
    'Content-Length': isBuffer ? body.length : Buffer.byteLength(JSON.stringify(body)),
    'Cache-Control': 'no-store',
    ...headers,
  });
  response.end(isBuffer ? body : JSON.stringify(body));
}

/** Answers an error; the unread body is discarded so the browser still receives the answer. */
function fail(response, status, code, message) {
  response.req.resume();
  send(response, status, { code, message });
}

/** Reads the body up to `limit` bytes; null if it is larger. */
async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function fileNameOf(request) {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/** Replaces every secret in a message, so a log line can never carry one. */
export function redactor(secrets) {
  const list = secrets.filter((secret) => typeof secret === 'string' && secret.length > 0);
  return (text) => list.reduce((acc, secret) => acc.split(secret).join('[oculto]'), text);
}

/**
 * HTTP server of the service.
 * @param {{
 *   getEnv?: () => Record<string, string | undefined>,
 *   fetchFn?: typeof fetch,
 *   sleep?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 *   pollIntervalMs?: number,
 *   maxWaitMs?: number,
 * }} [options]
 */
export function createCadServer(options = {}) {
  const getEnv = options.getEnv ?? (() => process.env);
  const writeLog = options.log ?? ((message) => console.log(message));

  return createServer(async (request, response) => {
    const { APS_CLIENT_ID: clientId, APS_CLIENT_SECRET: clientSecret } = getEnv();
    const log = (message) => writeLog(redactor([clientId, clientSecret])(message));
    try {
      const path = (request.url ?? '').split('?')[0];
      if (path !== ROUTE) return fail(response, 404, 'not_found', 'No existe esa ruta.');
      if (request.method !== 'POST') {
        return fail(response, 405, 'method_not_allowed', 'Usa POST.');
      }
      if (!clientId || !clientSecret) {
        log('Faltan APS_CLIENT_ID o APS_CLIENT_SECRET');
        return fail(
          response,
          503,
          'aps_not_configured',
          'El servicio de conversión no tiene credenciales de Autodesk. Define APS_CLIENT_ID y APS_CLIENT_SECRET en services/cad/.env.',
        );
      }

      const name = fileNameOf(request);
      if (!name || !/\.dwg$/i.test(name)) {
        return fail(response, 400, 'invalid_file_name', 'Falta el encabezado x-file-name con un nombre .dwg.');
      }
      const body = await readBody(request, MAX_DWG_BYTES);
      if (body === null) return fail(response, 413, 'file_too_large', 'El archivo supera los 200 MB.');
      if (body.length === 0) return fail(response, 400, 'empty_file', 'El archivo está vacío.');
      if (!looksLikeDwg(body)) return fail(response, 415, 'not_a_dwg', 'El archivo no parece un DWG de AutoCAD.');

      log(`Convirtiendo un DWG de ${body.length} bytes`);
      const aps = createApsClient({
        clientId,
        clientSecret,
        fetchFn: options.fetchFn,
        sleep: options.sleep,
        pollIntervalMs: options.pollIntervalMs,
        maxWaitMs: options.maxWaitMs,
        log,
      });
      const pdf = await aps.convertDwgToPdf(body);
      const pdfName = encodeURIComponent(name.replace(/\.dwg$/i, '.pdf'));
      log(`PDF listo: ${pdf.length} bytes`);
      return send(response, 200, pdf, { 'Content-Disposition': `attachment; filename*=UTF-8''${pdfName}` });
    } catch (error) {
      if (error instanceof ApsError) {
        log(`Falló la conversión (${error.code}, paso ${error.step ?? '?'}${error.status ? `, HTTP ${error.status}` : ''})`);
        const status = error.code === 'workitem_timeout' ? 504 : 502;
        return fail(response, status, error.code, error.message);
      }
      log(`Error inesperado: ${error instanceof Error ? error.name : 'desconocido'}`);
      return fail(response, 500, 'internal_error', 'Error interno del servicio de conversión.');
    }
  });
}

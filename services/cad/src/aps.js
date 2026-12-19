import { createHash, randomUUID } from 'node:crypto';

// Autodesk Platform Services (APS) client for one job: DWG in, PDF out.
// Endpoints checked against aps.autodesk.com (see README.md, section "Endpoints de APS").

const APS_HOST = 'https://developer.api.autodesk.com';
const TOKEN_URL = `${APS_HOST}/authentication/v2/token`;
const OSS_URL = `${APS_HOST}/oss/v2`;
const DA_URL = `${APS_HOST}/da/us-east/v3`;

/** Public Design Automation activity: plots a DWG to PDF. Inputs: HostDwg (get). Output: Result (put). */
export const ACTIVITY_ID = 'AutoCAD.PlotToPDF+prod';

/** The signed-upload endpoints need data:create besides data:write (OSS reference). */
export const SCOPES = 'code:all data:write data:create data:read bucket:create bucket:read';

const TERMINAL_FAILURES = new Set([
  'failedLimitProcessingTime',
  'failedDownload',
  'failedInstructions',
  'failedUpload',
  'failedUploadOptional',
  'cancelled',
]);

/** Error with a code the server maps to an HTTP status. The message never carries credentials. */
export class ApsError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {{ step?: string, status?: number }} [info]
   */
  constructor(code, message, info = {}) {
    super(message);
    this.name = 'ApsError';
    this.code = code;
    this.step = info.step;
    this.status = info.status;
  }
}

/**
 * Transient bucket key derived from the client id (3-128 chars of [-_.a-z0-9]).
 * A hash, so the client id itself does not travel in the key.
 */
export function bucketKeyFor(clientId) {
  return `gw-cad-${createHash('sha256').update(clientId).digest('hex').slice(0, 32)}`;
}

/**
 * @param {{
 *   clientId: string,
 *   clientSecret: string,
 *   fetchFn?: typeof fetch,
 *   sleep?: (ms: number) => Promise<void>,
 *   log?: (message: string) => void,
 *   pollIntervalMs?: number,
 *   maxWaitMs?: number,
 * }} options
 */
export function createApsClient(options) {
  const { clientId, clientSecret } = options;
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const log = options.log ?? (() => {});
  const pollIntervalMs = options.pollIntervalMs ?? 3000;
  const maxWaitMs = options.maxWaitMs ?? 10 * 60 * 1000;
  const bucketKey = bucketKeyFor(clientId);

  /** Calls APS; turns network failures and bad statuses into ApsError without echoing the response body. */
  async function call(step, url, init, { okStatuses = [200] } = {}) {
    let response;
    try {
      response = await fetchFn(url, init);
    } catch {
      throw new ApsError('aps_unreachable', 'No se pudo conectar con Autodesk.', { step });
    }
    if (!okStatuses.includes(response.status)) {
      if (response.status === 401 || response.status === 403) {
        throw new ApsError('aps_unauthorized', 'Autodesk rechazó las credenciales o los permisos de la app.', {
          step,
          status: response.status,
        });
      }
      throw new ApsError('aps_error', `Autodesk respondió ${response.status} en el paso "${step}".`, {
        step,
        status: response.status,
      });
    }
    return response;
  }

  async function json(step, url, init, extra) {
    const response = await call(step, url, init, extra);
    try {
      return await response.json();
    } catch {
      throw new ApsError('aps_error', `Autodesk devolvió una respuesta ilegible en el paso "${step}".`, { step });
    }
  }

  async function getToken() {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const body = new URLSearchParams({ grant_type: 'client_credentials', scope: SCOPES });
    const data = await json('token', TOKEN_URL, {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (typeof data.access_token !== 'string' || data.access_token === '') {
      throw new ApsError('aps_error', 'Autodesk no entregó un token.', { step: 'token' });
    }
    return data.access_token;
  }

  const authJson = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
  const objectUrl = (objectKey) => `${OSS_URL}/buckets/${encodeURIComponent(bucketKey)}/objects/${encodeURIComponent(objectKey)}`;

  async function ensureBucket(token) {
    // 200 = created, 409 = it already exists (a transient bucket lives 24 hours and is reused meanwhile).
    await call(
      'bucket',
      `${OSS_URL}/buckets`,
      { method: 'POST', headers: authJson(token), body: JSON.stringify({ bucketKey, policyKey: 'transient' }) },
      { okStatuses: [200, 409] },
    );
  }

  /** GET .../signeds3upload: one signed S3 URL for the whole object. */
  async function startUpload(token, objectKey, minutes) {
    const data = await json(
      'signeds3upload',
      `${objectUrl(objectKey)}/signeds3upload?minutesExpiration=${minutes}`,
      { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
    );
    if (typeof data.uploadKey !== 'string' || !Array.isArray(data.urls) || typeof data.urls[0] !== 'string') {
      throw new ApsError('aps_error', 'Autodesk devolvió una URL de subida inválida.', { step: 'signeds3upload' });
    }
    return { uploadKey: data.uploadKey, url: data.urls[0] };
  }

  /** POST .../signeds3upload: makes the uploaded bytes an OSS object. */
  async function completeUpload(token, objectKey, uploadKey) {
    await call('signeds3upload-complete', `${objectUrl(objectKey)}/signeds3upload`, {
      method: 'POST',
      headers: authJson(token),
      body: JSON.stringify({ uploadKey }),
    });
  }

  /** GET .../signeds3download: signed S3 URL to read the object. */
  async function signedDownload(token, objectKey, minutes) {
    const data = await json(
      'signeds3download',
      `${objectUrl(objectKey)}/signeds3download?minutesExpiration=${minutes}`,
      { method: 'GET', headers: { Authorization: `Bearer ${token}` } },
    );
    if (data.status !== 'complete' || typeof data.url !== 'string') {
      throw new ApsError('aps_error', 'Autodesk no tiene listo el archivo para bajarlo.', { step: 'signeds3download' });
    }
    return data.url;
  }

  async function putBytes(step, url, bytes) {
    await call(step, url, { method: 'PUT', body: bytes });
  }

  async function waitForWorkItem(token, workItemId) {
    let waited = 0;
    for (;;) {
      const item = await json('workitem-status', `${DA_URL}/workitems/${encodeURIComponent(workItemId)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (item.status === 'success') return;
      if (TERMINAL_FAILURES.has(item.status)) {
        throw new ApsError('workitem_failed', `La conversión en Autodesk terminó con el estado ${item.status}.`, {
          step: 'workitem-status',
        });
      }
      if (waited >= maxWaitMs) {
        throw new ApsError('workitem_timeout', 'La conversión en Autodesk tardó demasiado.', { step: 'workitem-status' });
      }
      await sleep(pollIntervalMs);
      waited += pollIntervalMs;
    }
  }

  /**
   * Converts a DWG to a PDF with all its layouts.
   * @param {Buffer} dwg
   * @returns {Promise<Buffer>}
   */
  async function convertDwgToPdf(dwg) {
    const job = randomUUID();
    const dwgKey = `${job}.dwg`;
    const pdfKey = `${job}.pdf`;

    log('APS: pidiendo token');
    const token = await getToken();
    await ensureBucket(token);

    log('APS: subiendo el DWG');
    const upload = await startUpload(token, dwgKey, 15);
    await putBytes('s3-put-dwg', upload.url, dwg);
    await completeUpload(token, dwgKey, upload.uploadKey);

    const readUrl = await signedDownload(token, dwgKey, 60);
    const target = await startUpload(token, pdfKey, 60);

    log('APS: creando el WorkItem');
    const workItem = await json('workitem-create', `${DA_URL}/workitems`, {
      method: 'POST',
      headers: authJson(token),
      body: JSON.stringify({
        activityId: ACTIVITY_ID,
        arguments: {
          HostDwg: { url: readUrl, verb: 'get' },
          Result: { url: target.url, verb: 'put' },
        },
      }),
    });
    if (typeof workItem.id !== 'string') {
      throw new ApsError('aps_error', 'Autodesk no devolvió el id del WorkItem.', { step: 'workitem-create' });
    }

    log('APS: esperando el WorkItem');
    await waitForWorkItem(token, workItem.id);

    log('APS: bajando el PDF');
    await completeUpload(token, pdfKey, target.uploadKey);
    const pdfUrl = await signedDownload(token, pdfKey, 15);
    const response = await call('s3-get-pdf', pdfUrl, { method: 'GET' });
    return Buffer.from(await response.arrayBuffer());
  }

  return { convertDwgToPdf };
}

// Thin client for the GravelWorks REST API. Only Node's built-in fetch; no dependencies.

export const DEFAULT_API_URL = 'http://127.0.0.1:8000/api';
export const DEFAULT_TIMEOUT_MS = 15_000;

/** A failure of the backend call, already worded for the agent (Spanish). */
export class ApiFailure extends Error {
  constructor(message, { status = null, code = null, details = null } = {}) {
    super(message);
    this.name = 'ApiFailure';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Removes trailing slashes; rejects anything that is not an http(s) URL. */
export function normalizeBaseUrl(raw) {
  const value = (raw ?? '').trim() || DEFAULT_API_URL;
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`GW_API_URL no es una dirección válida: ${value}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`GW_API_URL debe empezar con http:// o https://: ${value}`);
  }
  return value.replace(/\/+$/, '');
}

const enc = encodeURIComponent;

function describeBody(text) {
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object') return body;
  } catch {
    // Not JSON: use the raw text below.
  }
  return null;
}

export function createApi({ baseUrl, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
  const base = normalizeBaseUrl(baseUrl);

  async function request(method, path, { body, as = 'json' } = {}) {
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: body === undefined ? { accept: '*/*' } : { 'content-type': 'application/json', accept: '*/*' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      throw new ApiFailure(
        timedOut
          ? `El backend de GravelWorks no respondió en ${Math.round(timeoutMs / 1000)} s (${base}).`
          : `No se pudo conectar con el backend de GravelWorks en ${base}. Revisa que esté encendido o cambia GW_API_URL.`,
      );
    }
    const text = await response.text();
    if (!response.ok) {
      const parsed = describeBody(text);
      const message = parsed?.message ?? (text.trim().slice(0, 200) || response.statusText);
      throw new ApiFailure(`El backend respondió ${response.status}: ${message}`, {
        status: response.status,
        code: parsed?.code ?? null,
        details: parsed?.details ?? null,
      });
    }
    if (as === 'text') return text;
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      throw new ApiFailure('El backend respondió algo que no es JSON; revisa que GW_API_URL apunte a la API de GravelWorks.', {
        status: response.status,
      });
    }
  }

  return {
    baseUrl: base,
    listProjects: () => request('GET', '/projects'),
    listPages: (projectId) => request('GET', `/projects/${enc(projectId)}/pages`),
    listConditions: (projectId) => request('GET', `/projects/${enc(projectId)}/conditions`),
    projectQuantities: (projectId) => request('GET', `/projects/${enc(projectId)}/quantities`),
    pageTakeoff: (pageId) => request('GET', `/pages/${enc(pageId)}/takeoff`),
    exportCsv: (projectId) => request('GET', `/projects/${enc(projectId)}/export.csv`, { as: 'text' }),
    createCondition: (projectId, body) => request('POST', `/projects/${enc(projectId)}/conditions`, { body }),
  };
}

import { describe, expect, it } from 'vitest';
import { ApiError, errorMessage, isApiErrorBody, networkError } from './errors';

describe('isApiErrorBody', () => {
  it('accepts a body with a code and a message', () => {
    expect(isApiErrorBody({ code: 'not_found', message: 'x' })).toBe(true);
    expect(isApiErrorBody({ code: 'not_found', message: 'x', details: { a: 1 } })).toBe(true);
  });

  it('rejects anything else', () => {
    for (const value of [null, undefined, 'texto', 42, [], {}, { code: 'x' }, { message: 'x' }, { code: 1, message: 'x' }]) {
      expect(isApiErrorBody(value), JSON.stringify(value)).toBe(false);
    }
  });
});

describe('ApiError', () => {
  it('keeps status, code and details, and defaults details to empty', () => {
    const error = new ApiError(409, 'duplicate_condition', 'raw');
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'ApiError', status: 409, code: 'duplicate_condition', message: 'raw', details: {} });
    expect(new ApiError(400, 'x', 'y', { field: 'name' }).details).toEqual({ field: 'name' });
  });
});

describe('networkError', () => {
  it('is status 0 with the network code, and keeps the cause only when there is one', () => {
    const cause = new TypeError('fetch failed');
    expect(networkError(cause)).toMatchObject({ status: 0, code: 'network_error', cause });
    expect('cause' in networkError()).toBe(false);
  });
});

describe('errorMessage', () => {
  it('picks the Spanish text by code', () => {
    expect(errorMessage(new ApiError(413, 'file_too_large', 'raw'))).toBe('El archivo supera los 200 MB.');
    expect(errorMessage(new ApiError(409, 'duplicate_condition', 'raw'))).toBe('Ya existe una partida de ese tipo con ese nombre.');
    expect(errorMessage(networkError())).toContain('No se pudo conectar');
  });

  it('knows the codes of the undo of the assistant', () => {
    for (const code of ['UNDO_NOT_LATEST', 'UNDO_ATTEMPTED', 'UNDO_CHANGED', 'UNDO_UNSUPPORTED']) {
      expect(errorMessage(new ApiError(409, code, 'raw')), code).not.toBe('Algo salió mal. Inténtalo de nuevo.');
    }
  });

  it('never shows the text the server sent, for a known or an unknown code', () => {
    const raw = 'psycopg2.errors.UniqueViolation: detail at db-internal-7';
    expect(errorMessage(new ApiError(409, 'duplicate_condition', raw))).not.toContain('psycopg2');
    expect(errorMessage(new ApiError(400, 'code_nobody_knows', raw))).not.toContain('psycopg2');
    expect(errorMessage(new ApiError(500, 'internal', raw))).not.toContain('psycopg2');
  });

  it('the code wins over the status', () => {
    expect(errorMessage(new ApiError(500, 'empty_file', 'raw'))).toBe('El archivo está vacío.');
    expect(errorMessage(new ApiError(404, 'empty_file', 'raw'))).toBe('El archivo está vacío.');
  });

  it('falls back to the status: 404 as not found, 5xx as a server problem', () => {
    expect(errorMessage(new ApiError(404, 'other', 'raw'))).toBe('No encontramos lo que buscas.');
    expect(errorMessage(new ApiError(500, 'other', 'raw'))).toBe('El servidor tuvo un problema. Inténtalo de nuevo en un momento.');
    expect(errorMessage(new ApiError(503, 'other', 'raw'))).toContain('El servidor tuvo un problema');
  });

  it('is generic for any other status and for values that are not an ApiError', () => {
    const generic = 'Algo salió mal. Inténtalo de nuevo.';
    expect(errorMessage(new ApiError(400, 'other', 'raw'))).toBe(generic);
    expect(errorMessage(new ApiError(499, 'other', 'raw'))).toBe(generic);
    expect(errorMessage(new Error('boom'))).toBe(generic);
    expect(errorMessage(null)).toBe(generic);
    expect(errorMessage(undefined)).toBe(generic);
    expect(errorMessage('texto')).toBe(generic);
  });

  // Bug probe: the message table is a plain object, so a code that is the name of an Object.prototype
  // member ("constructor", "toString") finds a function and `errorMessage` returns it instead of a text.
  it.fails('returns a text, never a function, for a code that names an Object.prototype member', () => {
    expect(typeof errorMessage(new ApiError(400, 'constructor', 'raw'))).toBe('string');
    expect(errorMessage(new ApiError(400, 'toString', 'raw'))).toBe('Algo salió mal. Inténtalo de nuevo.');
  });
});

import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES } from '../api/types';
import { validateFile } from './validateFile';

const file = (name: string, type: string, size = 1024) => ({ name, type, size });

describe('validateFile', () => {
  it('accepts PDF, JPG and PNG by MIME type', () => {
    expect(validateFile(file('planos.pdf', 'application/pdf'))).toEqual({ ok: true, mime: 'application/pdf' });
    expect(validateFile(file('foto.jpg', 'image/jpeg'))).toEqual({ ok: true, mime: 'image/jpeg' });
    expect(validateFile(file('foto.jpeg', 'image/jpeg'))).toEqual({ ok: true, mime: 'image/jpeg' });
    expect(validateFile(file('corte.png', 'image/png'))).toEqual({ ok: true, mime: 'image/png' });
  });

  it('falls back to the extension when the browser gives no usable MIME type', () => {
    expect(validateFile(file('PLANOS.PDF', ''))).toEqual({ ok: true, mime: 'application/pdf' });
    expect(validateFile(file('foto.JPEG', 'application/octet-stream'))).toEqual({ ok: true, mime: 'image/jpeg' });
    expect(validateFile(file('corte.png', ''))).toEqual({ ok: true, mime: 'image/png' });
  });

  it('normalizes the non-standard image/jpg', () => {
    expect(validateFile(file('foto.jpg', 'image/jpg'))).toEqual({ ok: true, mime: 'image/jpeg' });
  });

  it('rejects other types with a message in Spanish', () => {
    for (const candidate of [
      file('planta.dwg', ''),
      file('planta.tiff', 'image/tiff'),
      file('notas.txt', 'text/plain'),
      file('sin-extension', ''),
      // A declared type that is not accepted wins over the extension.
      file('renombrado.pdf', 'text/html'),
    ]) {
      const result = validateFile(candidate);
      expect(result).toMatchObject({ ok: false, reason: 'unsupported_type' });
      expect(result.ok === false && result.message).toBe('Ese tipo de archivo no se admite. Sube un PDF, JPG o PNG.');
    }
  });

  it('rejects an empty file', () => {
    expect(validateFile(file('planos.pdf', 'application/pdf', 0))).toEqual({
      ok: false,
      reason: 'empty',
      message: 'El archivo está vacío.',
    });
  });

  it('rejects a file larger than 200 MB and accepts one of exactly 200 MB', () => {
    expect(validateFile(file('planos.pdf', 'application/pdf', MAX_UPLOAD_BYTES))).toMatchObject({ ok: true });
    expect(validateFile(file('planos.pdf', 'application/pdf', MAX_UPLOAD_BYTES + 1))).toEqual({
      ok: false,
      reason: 'too_large',
      message: 'El archivo supera los 200 MB.',
    });
  });

  it('works on a real File whose size is simulated', () => {
    const big = new File(['x'], 'enorme.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 201 * 1024 * 1024 });
    expect(validateFile(big)).toMatchObject({ ok: false, reason: 'too_large' });
  });
});

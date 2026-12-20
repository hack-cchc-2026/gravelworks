// @vitest-environment node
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

  it('accepts an AutoCAD DWG and declares the MIME of the PDF it becomes', () => {
    const converted = { ok: true, mime: 'application/pdf', dwg: true };
    // Browsers usually give no type for a DWG; some systems give a vendor one.
    expect(validateFile(file('plano.dwg', ''))).toEqual(converted);
    expect(validateFile(file('PLANO.DWG', 'application/octet-stream'))).toEqual(converted);
    expect(validateFile(file('plano.dwg', 'image/vnd.dwg'))).toEqual(converted);
    expect(validateFile(file('plano.dwg', 'application/acad'))).toEqual(converted);
  });

  it('applies the same size checks to a DWG', () => {
    expect(validateFile(file('plano.dwg', '', 0))).toMatchObject({ ok: false, reason: 'empty' });
    expect(validateFile(file('plano.dwg', '', MAX_UPLOAD_BYTES))).toMatchObject({ ok: true, dwg: true });
    expect(validateFile(file('plano.dwg', '', MAX_UPLOAD_BYTES + 1))).toMatchObject({ ok: false, reason: 'too_large' });
  });

  it('accepts the ZIP of the project package by its extension, with the types browsers give it (CUB-01)', () => {
    const zip = { ok: true, mime: 'application/zip', zip: true };
    expect(validateFile(file('antecedentes.zip', 'application/zip'))).toEqual(zip);
    expect(validateFile(file('ANTECEDENTES.ZIP', ''))).toEqual(zip);
    expect(validateFile(file('antecedentes.zip', 'application/x-zip-compressed'))).toEqual(zip);
    expect(validateFile(file('antecedentes.zip', 'application/octet-stream'))).toEqual(zip);
    expect(validateFile(file('antecedentes.zip', 'text/html'))).toMatchObject({ ok: false, reason: 'unsupported_type' });
    expect(validateFile(file('antecedentes.rar', 'application/zip'))).toMatchObject({ ok: false, reason: 'unsupported_type' });
    expect(validateFile(file('antecedentes.zip', '', 0))).toMatchObject({ ok: false, reason: 'empty' });
    expect(validateFile(file('antecedentes.zip', '', MAX_UPLOAD_BYTES + 1))).toMatchObject({ ok: false, reason: 'too_large' });
  });

  it('does not take a DWG name with a foreign type as a DWG', () => {
    expect(validateFile(file('plano.dwg', 'text/html'))).toMatchObject({ ok: false, reason: 'unsupported_type' });
  });

  it('does not mark PDF, JPG or PNG as DWG', () => {
    expect(validateFile(file('planos.pdf', 'application/pdf'))).not.toHaveProperty('dwg');
  });

  it('normalizes the non-standard image/jpg', () => {
    expect(validateFile(file('foto.jpg', 'image/jpg'))).toEqual({ ok: true, mime: 'image/jpeg' });
  });

  it('rejects other types with a message in Spanish', () => {
    for (const candidate of [
      file('planta.dxf', ''),
      file('planta.dwg.txt', ''),
      file('planta.tiff', 'image/tiff'),
      file('notas.txt', 'text/plain'),
      file('sin-extension', ''),
      // A declared type that is not accepted wins over the extension.
      file('renombrado.pdf', 'text/html'),
    ]) {
      const result = validateFile(candidate);
      expect(result).toMatchObject({ ok: false, reason: 'unsupported_type' });
      expect(result.ok === false && result.message).toBe('Ese tipo de archivo no se admite. Sube un PDF, JPG, PNG, DWG o ZIP.');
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

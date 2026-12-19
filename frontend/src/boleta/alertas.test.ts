import { describe, expect, it } from 'vitest';
import { addDays } from '../gestion/dates';
import { HOY } from '../gestion/testData';
import { alertasBoletas } from './alertas';
import { boleta, documento, extension } from './testData';

const CIERRE = addDays(HOY, 15);
const MINIMA = addDays(CIERRE, 60);
const kinds = (boletas: Parameters<typeof alertasBoletas>[0], cierre: string | null = CIERRE) => alertasBoletas(boletas, cierre, HOY).map((alerta) => alerta.kind);

/** An issued boleta that expires `dias` days from today, and whose minimum validity is the day of `MINIMA`. */
const emitida = (dias: number, extra: Partial<Parameters<typeof boleta>[1]> = {}) => boleta('b', { estado: 'emitida', vencimiento: addDays(HOY, dias), vigenciaMinima: MINIMA, numero: '41872', banco: 'Banco Estado', ...extra });

describe('alertasBoletas, the expiry against the minimum validity', () => {
  it('alerts in danger when the expiry falls before the minimum validity', () => {
    const [alerta] = alertasBoletas([emitida(70)], CIERRE, HOY);
    expect(alerta).toMatchObject({ kind: 'boleta-vigencia', tone: 'danger', boletaId: 'b' });
    expect(alerta.text).toContain('Boleta de seriedad de la oferta N° 41872 (Banco Estado)');
    expect(alerta.text).toContain('5 días antes de la vigencia mínima');
  });

  it('is quiet on the exact day and one day before alerts', () => {
    expect(kinds([emitida(75)])).toEqual([]);
    expect(kinds([emitida(74)])).toEqual(['boleta-vigencia']);
  });

  it('takes the minimum validity from the days after the cierre when no day is written', () => {
    expect(kinds([emitida(70, { vigenciaMinima: null, vigenciaExigida: 60 })])).toEqual(['boleta-vigencia']);
    expect(kinds([emitida(75, { vigenciaMinima: null, vigenciaExigida: 60 })])).toEqual([]);
  });

  it('does not know without the expiry or the minimum validity', () => {
    expect(kinds([emitida(70, { vigenciaMinima: null })])).toEqual([]);
    expect(kinds([emitida(70, { vigenciaMinima: null, vigenciaExigida: 60 })], null)).toEqual([]);
    expect(kinds([boleta('b', { estado: 'emitida', vigenciaMinima: MINIMA })])).toEqual([]);
  });

  it('is corrected by an approved extension that goes far enough', () => {
    const aprobada = extension('e', { estado: 'aprobada', nuevoVencimiento: addDays(HOY, 100) });
    const conCarta = [documento('d', { tipo: 'extension', extensionId: 'e' })];
    expect(kinds([emitida(70, { extensiones: [aprobada], documentos: conCarta })])).toEqual([]);
  });

  it('is not corrected by a rejected one, nor by an approved one that stays short', () => {
    expect(kinds([emitida(70, { extensiones: [extension('e', { estado: 'rechazada', nuevoVencimiento: addDays(HOY, 100) })] })])).toEqual(['boleta-vigencia']);
    const corta = extension('e', { estado: 'aprobada', nuevoVencimiento: addDays(HOY, 72) });
    expect(kinds([emitida(70, { extensiones: [corta], documentos: [documento('d', { tipo: 'extension', extensionId: 'e' })] })])).toEqual(['boleta-vigencia']);
  });

  it('is only a warning while an extension that would fix it waits for the bank', () => {
    const pedida = extension('e', { solicitud: addDays(HOY, -1), nuevoVencimiento: addDays(HOY, 100) });
    const [alerta] = alertasBoletas([emitida(70, { extensiones: [pedida] })], CIERRE, HOY);
    expect(alerta).toMatchObject({ kind: 'boleta-vigencia', tone: 'warning' });
    expect(alerta.text).toContain('La extensión pedida el 17-12-2026 lo corrige cuando el banco la apruebe');
  });

  it('stays in danger when the extension asked would not reach either', () => {
    const corta = extension('e', { nuevoVencimiento: addDays(HOY, 72) });
    expect(alertasBoletas([emitida(70, { extensiones: [corta] })], CIERRE, HOY)[0].tone).toBe('danger');
  });
});

describe('alertasBoletas, expiring without an extension', () => {
  const sinVigencia = { vigenciaMinima: null };

  it('alerts when it expires in 15 days or fewer, and not in 16', () => {
    expect(alertasBoletas([emitida(15, sinVigencia)], CIERRE, HOY)[0]).toMatchObject({ kind: 'boleta-vence', tone: 'warning' });
    expect(kinds([emitida(16, sinVigencia)])).toEqual([]);
  });

  it('says how soon, and that it already expired', () => {
    expect(alertasBoletas([emitida(15, sinVigencia)], CIERRE, HOY)[0].text).toContain('vence en 15 días (02-01-2027) y no hay una extensión pedida');
    const [vencida] = alertasBoletas([emitida(-3, sinVigencia)], CIERRE, HOY);
    expect(vencida).toMatchObject({ kind: 'boleta-vence', tone: 'danger' });
    expect(vencida.text).toContain('venció hace 3 días');
  });

  it('is quiet when an extension was asked, even if it is not approved yet', () => {
    expect(kinds([emitida(5, { ...sinVigencia, extensiones: [extension('e', { nuevoVencimiento: addDays(HOY, 60) })] })])).toEqual([]);
  });

  it('counts an approved extension as the new expiry', () => {
    const aprobada = extension('e', { estado: 'aprobada', nuevoVencimiento: addDays(HOY, 90) });
    expect(kinds([emitida(5, { ...sinVigencia, extensiones: [aprobada], documentos: [documento('d', { tipo: 'extension', extensionId: 'e' })] })])).toEqual([]);
  });

  it('only watches a boleta in hand: not one that is still to ask or only asked', () => {
    expect(kinds([emitida(5, { ...sinVigencia, estado: 'por-pedir' })])).toEqual([]);
    expect(kinds([emitida(5, { ...sinVigencia, estado: 'solicitada' })])).toEqual([]);
    expect(kinds([emitida(5, { ...sinVigencia, estado: 'entregada' })])).toEqual(['boleta-vence']);
  });
});

describe('alertasBoletas, an approved extension without its document', () => {
  const aprobada = extension('e', { estado: 'aprobada', nuevoVencimiento: addDays(HOY, 100) });

  it('alerts when no «carta de extensión» is recorded for it', () => {
    const [alerta] = alertasBoletas([emitida(70, { extensiones: [aprobada] })], CIERRE, HOY);
    expect(alerta).toMatchObject({ kind: 'boleta-extension-sin-documento', tone: 'warning', id: 'boleta-extension-sin-documento:e' });
  });

  it('is quiet with the letter of that extension', () => {
    expect(kinds([emitida(70, { extensiones: [aprobada], documentos: [documento('d', { tipo: 'extension', extensionId: 'e' })] })])).toEqual([]);
  });

  it('does not take another kind of document, nor the letter of another extension', () => {
    const otro = extension('f', { estado: 'aprobada', nuevoVencimiento: addDays(HOY, 90) });
    const docs = [documento('a', { tipo: 'boleta' }), documento('b', { tipo: 'extension', extensionId: 'f' })];
    expect(kinds([emitida(70, { extensiones: [aprobada, otro], documentos: docs })])).toEqual(['boleta-extension-sin-documento']);
  });

  it('does not ask for it while the extension is only asked or was rejected', () => {
    expect(kinds([emitida(70, { vigenciaMinima: null, extensiones: [extension('e'), extension('f', { estado: 'rechazada' })] })])).toEqual([]);
  });
});

describe('alertasBoletas, in general', () => {
  it('says nothing about a boleta that was given back', () => {
    expect(kinds([emitida(-3, { estado: 'devuelta' })])).toEqual([]);
  });

  it('has nothing to say without boletas, and tells each boleta apart', () => {
    expect(kinds([])).toEqual([]);
    const ids = alertasBoletas([emitida(70, { id: 'a' }), emitida(70, { id: 'b' })], CIERRE, HOY).map((alerta) => alerta.id);
    expect(ids).toEqual(['boleta-vigencia:a', 'boleta-vigencia:b']);
  });
});

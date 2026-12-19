import { describe, expect, it } from 'vitest';
import { EMPTY_STATE } from '../gestion/types';
import {
  addBoleta,
  addDocumento,
  addExtension,
  avanceBoleta,
  nombreBoleta,
  proximoVencimiento,
  removeBoleta,
  removeDocumento,
  removeExtension,
  updateBoleta,
  updateExtension,
  vencimientoEfectivo,
  vencimientoOriginal,
  vigencia,
  vigenciaMinima,
} from './model';
import { boleta, documento, extension } from './testData';

describe('the dates of a boleta', () => {
  it('reads the expiry as a day, or as the emisión plus the duration', () => {
    expect(vencimientoOriginal(boleta('b', { vencimiento: '2027-01-20', emision: '2026-12-01', duracion: 10 }))).toBe('2027-01-20');
    expect(vencimientoOriginal(boleta('b', { emision: '2026-12-20', duracion: 90 }))).toBe('2027-03-20');
    expect(vencimientoOriginal(boleta('b', { duracion: 90 }))).toBeNull();
  });

  it('moves the expiry only with an approved extension that goes further', () => {
    const base = boleta('b', { vencimiento: '2027-01-20' });
    expect(vencimientoEfectivo({ ...base, extensiones: [extension('e', { nuevoVencimiento: '2027-03-01' })] })).toBe('2027-01-20');
    expect(vencimientoEfectivo({ ...base, extensiones: [extension('e', { estado: 'rechazada', nuevoVencimiento: '2027-03-01' })] })).toBe('2027-01-20');
    expect(vencimientoEfectivo({ ...base, extensiones: [extension('e', { estado: 'aprobada', nuevoVencimiento: '2027-03-01' })] })).toBe('2027-03-01');
    // An approved extension that is earlier than the expiry does not shorten it.
    expect(vencimientoEfectivo({ ...base, extensiones: [extension('e', { estado: 'aprobada', nuevoVencimiento: '2027-01-05' })] })).toBe('2027-01-20');
  });

  it('takes the latest of several approved extensions', () => {
    const extensiones = [extension('a', { estado: 'aprobada', nuevoVencimiento: '2027-02-10' }), extension('b', { estado: 'aprobada', nuevoVencimiento: '2027-03-10' })];
    expect(vencimientoEfectivo(boleta('b', { vencimiento: '2027-01-20', extensiones }))).toBe('2027-03-10');
  });

  it('reads the minimum validity as a day, or as days after the cierre', () => {
    expect(vigenciaMinima(boleta('b', { vigenciaMinima: '2027-03-03', vigenciaExigida: 10 }), '2027-01-02')).toBe('2027-03-03');
    expect(vigenciaMinima(boleta('b', { vigenciaExigida: 60 }), '2027-01-02')).toBe('2027-03-03');
    expect(vigenciaMinima(boleta('b', { vigenciaExigida: 60 }), null)).toBeNull();
  });

  it('says how many days of margin the boleta has, negative when it falls short', () => {
    const corta = boleta('b', { vencimiento: '2027-02-26', vigenciaExigida: 60 });
    expect(vigencia(corta, '2027-01-02')).toEqual({ vence: '2027-02-26', minima: '2027-03-03', holgura: -5, cumple: false });
    const extendida = { ...corta, extensiones: [extension('e', { estado: 'aprobada', nuevoVencimiento: '2027-04-10' })] };
    expect(vigencia(extendida, '2027-01-02')).toMatchObject({ vence: '2027-04-10', holgura: 38, cumple: true });
    expect(vigencia(boleta('b'), '2027-01-02')).toBeNull();
  });
});

describe('names and progress', () => {
  it('names a boleta with what is known', () => {
    expect(nombreBoleta({ tipo: 'cumplimiento', numero: '', banco: '' })).toBe('Boleta de fiel cumplimiento');
    expect(nombreBoleta({ tipo: 'seriedad', numero: ' 123 ', banco: 'Banco Estado' })).toBe('Boleta de seriedad de la oferta N° 123 (Banco Estado)');
  });

  it('moves from por pedir to entregada', () => {
    expect(avanceBoleta(boleta('b'))).toBe(0);
    expect(avanceBoleta(boleta('b', { estado: 'entregada' }))).toBe(1);
  });

  it('finds the nearest expiry of the boletas in play', () => {
    const emitida = (id: string, vencimiento: string, estado: 'emitida' | 'devuelta' | 'por-pedir' = 'emitida') => boleta(id, { estado, vencimiento });
    expect(proximoVencimiento([emitida('a', '2027-03-01'), emitida('b', '2027-02-01'), emitida('c', '2027-01-01', 'devuelta'), emitida('d', '2026-12-30', 'por-pedir')])).toBe('2027-02-01');
    expect(proximoVencimiento([])).toBeNull();
  });
});

describe('changes to the state of Gestión', () => {
  const con = (...boletas: ReturnType<typeof boleta>[]) => ({ ...EMPTY_STATE, boletas });

  it('adds, edits and removes a boleta', () => {
    const added = addBoleta(EMPTY_STATE, boleta('b'));
    expect(added.boletas).toHaveLength(1);
    expect(updateBoleta(added, 'b', { banco: 'Banco Estado' }).boletas[0].banco).toBe('Banco Estado');
    expect(removeBoleta(added, 'b').boletas).toEqual([]);
  });

  it('returns the same state when the boleta is not there', () => {
    const state = con(boleta('b'));
    expect(updateBoleta(state, 'x', { banco: 'Y' })).toBe(state);
    expect(removeBoleta(state, 'x')).toBe(state);
    expect(addExtension(state, 'x', extension('e'))).toBe(state);
  });

  it('adds and edits an extension, which corrects the expiry once approved', () => {
    let state = con(boleta('b', { vencimiento: '2027-01-20' }));
    state = addExtension(state, 'b', extension('e', { nuevoVencimiento: '2027-03-01' }));
    expect(vencimientoEfectivo(state.boletas[0])).toBe('2027-01-20');
    state = updateExtension(state, 'b', 'e', { estado: 'aprobada' });
    expect(vencimientoEfectivo(state.boletas[0])).toBe('2027-03-01');
  });

  it('removing an extension also removes its letters, and only its letters', () => {
    let state = con(boleta('b', { extensiones: [extension('e'), extension('f')], documentos: [documento('x', { tipo: 'extension', extensionId: 'e' }), documento('y', { tipo: 'extension', extensionId: 'f' }), documento('z')] }));
    state = removeExtension(state, 'b', 'e');
    expect(state.boletas[0].extensiones.map((item) => item.id)).toEqual(['f']);
    expect(state.boletas[0].documentos.map((item) => item.id)).toEqual(['y', 'z']);
  });

  it('adds and removes a document', () => {
    let state = addDocumento(con(boleta('b')), 'b', documento('d'));
    expect(state.boletas[0].documentos).toHaveLength(1);
    state = removeDocumento(state, 'b', 'd');
    expect(state.boletas[0].documentos).toEqual([]);
  });
});

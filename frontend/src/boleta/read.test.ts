import { describe, expect, it } from 'vitest';
import { createLocalStorageGestionStore, readState } from '../gestion/store';
import { BOLETA_MIGRADA_ID, boletaDeLasFechas, readBoletas } from './read';

const OLD = { monto: 4_200_000, vigenciaExigida: 60, emision: '2026-12-10', duracion: 90 };
const saved = (state: object) => JSON.stringify(state);

describe('the boleta saved in the key dates by earlier versions', () => {
  it('becomes the first boleta of the list, a seriedad one, without losing any of its four data', () => {
    expect(boletaDeLasFechas(OLD)).toMatchObject({
      id: BOLETA_MIGRADA_ID,
      tipo: 'seriedad',
      estado: 'emitida',
      monto: 4_200_000,
      moneda: 'CLP',
      vigenciaExigida: 60,
      emision: '2026-12-10',
      duracion: 90,
      vencimiento: null,
      vigenciaMinima: null,
      extensiones: [],
      documentos: [],
    });
  });

  it('keeps a boleta that only has some of the data, and is still to ask while it has no emisión', () => {
    expect(boletaDeLasFechas({ monto: 5, vigenciaExigida: null, emision: null, duracion: null })).toMatchObject({ monto: 5, estado: 'por-pedir' });
    expect(boletaDeLasFechas({ vigenciaExigida: 30 })).toMatchObject({ vigenciaExigida: 30, monto: null });
    expect(boletaDeLasFechas({ duracion: 90 })).toMatchObject({ duracion: 90, emision: null });
  });

  it('leaves no boleta when none of the four data was written', () => {
    expect(boletaDeLasFechas({ monto: null, vigenciaExigida: null, emision: null, duracion: null })).toBeNull();
    expect(boletaDeLasFechas(undefined)).toBeNull();
    expect(boletaDeLasFechas('x')).toBeNull();
  });

  it('is read from a saved state that has no list of boletas', () => {
    const state = readState(saved({ fechas: { cierre: '2027-01-02', boleta: OLD }, equipo: [], tareas: [] }));
    expect(state?.boletas).toHaveLength(1);
    expect(state?.boletas[0]).toMatchObject({ monto: 4_200_000, vigenciaExigida: 60, emision: '2026-12-10', duracion: 90 });
    expect(state?.fechas).toEqual({ cierre: '2027-01-02', consultas: null, respuestas: null, visita: null });
  });

  it('is no longer used once the list exists, even an empty one', () => {
    expect(readState(saved({ fechas: { boleta: OLD }, boletas: [] }))?.boletas).toEqual([]);
  });

  it('a project without any boleta stays with none', () => {
    expect(readState(saved({ fechas: { cierre: '2027-01-02' } }))?.boletas).toEqual([]);
  });

  it('is saved as a list the next time the project is changed, and the list is what is read back', () => {
    localStorage.clear();
    const key = 'gw:gestion:p-1';
    localStorage.setItem(key, saved({ fechas: { cierre: '2027-01-02', boleta: OLD }, equipo: [], tareas: [] }));
    const store = createLocalStorageGestionStore(localStorage);
    const before = store.get('p-1');
    store.set('p-1', { ...before, fechas: { ...before.fechas, consultas: '2026-12-28' } });
    const raw = JSON.parse(localStorage.getItem(key) ?? '{}');
    expect(raw.boletas).toHaveLength(1);
    expect(raw.fechas.boleta).toBeUndefined();
    expect(createLocalStorageGestionStore(localStorage).get('p-1').boletas[0]).toMatchObject({ id: BOLETA_MIGRADA_ID, monto: 4_200_000, duracion: 90 });
    localStorage.clear();
  });
});

describe('the list of boletas, cleaned', () => {
  const ok = { id: 'b', tipo: 'cumplimiento', banco: 'Banco Estado', numero: '7', beneficiario: 'Mandante', monto: 10, moneda: 'UF', estado: 'entregada' };

  it('keeps what fits and puts the rest back to a safe value', () => {
    const [boleta] = readBoletas([{ ...ok, tipo: 'raro', moneda: 'EUR', estado: 'raro', monto: -3, emision: '2026-02-31', vencimiento: '2027-01-20' }], undefined);
    expect(boleta).toMatchObject({ tipo: 'seriedad', moneda: 'CLP', estado: 'por-pedir', monto: null, emision: null, vencimiento: '2027-01-20' });
  });

  it('drops what is not a boleta, an extension or a document with a name', () => {
    const boletas = readBoletas(
      [
        7,
        { sinId: true },
        {
          ...ok,
          extensiones: [{ id: 'e', motivo: 'Cierre', estado: 'rara', nuevoVencimiento: 'no', comision: 'x' }, { motivo: 'sin id' }],
          documentos: [{ id: 'd', nombre: 'carta.pdf', tipo: 'extension', extensionId: 'e' }, { id: 'x', nombre: '  ' }, { id: 'y', nombre: 'a.pdf', tipo: 'extension', extensionId: 'nada' }],
        },
      ],
      undefined,
    );
    expect(boletas).toHaveLength(1);
    expect(boletas[0].extensiones).toEqual([{ id: 'e', solicitud: null, nuevoVencimiento: null, motivo: 'Cierre', estado: 'solicitada', comision: null }]);
    expect(boletas[0].documentos.map((doc) => [doc.id, doc.extensionId])).toEqual([['d', 'e'], ['y', null]]);
  });
});

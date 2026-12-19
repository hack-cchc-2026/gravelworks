import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStorageAclaracionesStore } from '../pendientes/aclaraciones/store';
import { createLocalStoragePendientesStore } from '../pendientes/store';
import { buildRevision } from './engine';
import { clasificarSupuestos } from './preguntas';
import { EMPTY_REVISION, readRevision } from './store';
import { cleanInput, condition, row } from './testData';
import { demoInput } from './demo.test';

const P = 'p-1';

describe('questions for the assumptions', () => {
  beforeEach(() => window.localStorage.clear());

  it('writes each question for the mandante, with the partida and the effect', async () => {
    const { supuestos } = buildRevision(await demoInput());
    const altura = supuestos.find((item) => item.id.startsWith('sup:altura:') && item.partida?.startsWith('Pilar'));
    expect(altura?.pregunta).toMatch(/^¿Cuál es la altura libre de «Pilar 30×30»/);
    expect(altura?.partida).toBe('Pilar 30×30');
    expect(altura?.impacto).toMatch(/^Si la altura cambia 10 cm, afecta \$[\d.]+ en la partida «Pilar 30×30»\.$/);
    const cotizacion = supuestos.find((item) => item.id.startsWith('sup:cotizacion:') && item.titulo.includes('Adhesivo'));
    expect(cotizacion?.pregunta).toBe('¿Cuál es la especificación de «Adhesivo para cerámica» (formato, marca de referencia y calidad)?');
    // A question never uses the forbidden words of the interface.
    for (const item of supuestos) expect(`${item.titulo} ${item.pregunta} ${item.detalle}`).not.toMatch(/…|sin dato|pronto/i);
  });

  const conditions = [condition('c-p', 'Pilar 30×30', 'count', { height_in: 94.488 })];
  const supuestos = buildRevision(cleanInput({ conditions, rows: [row('c-p', 'Pilar', 'volume.M3', 10, { kind: 'count' })], prices: { 'c-p|volume.M3': 1000 }, presupuesto: { settings: { gg: 15, utilidades: 10, imprevistos: 0, areaKey: null }, saved: false } })).supuestos;
  const [altura, gg] = [supuestos.find((item) => item.id === 'sup:altura:c-p')!, supuestos.find((item) => item.id === 'sup:porcentaje:gg')!];

  it('counts open, asked and resolved ones without overlap', () => {
    const pendientes = createLocalStoragePendientesStore(window.localStorage);
    const aclaraciones = createLocalStorageAclaracionesStore(window.localStorage);
    const idAltura = pendientes.addCustom(P, altura.pregunta)!;
    const state = { ...EMPTY_REVISION, preguntados: { [altura.id]: idAltura }, resueltos: ['sup:que-ya-no-existe'] };
    let result = clasificarSupuestos(supuestos, state, pendientes.get(P), aclaraciones.get(P).items);
    expect(result.items.find((item) => item.supuesto.id === altura.id)).toMatchObject({ estado: 'preguntado', consultaId: idAltura });
    // Open ones include the asked ones; resolved counts the one the rules no longer find.
    expect(result.cuenta).toEqual({ abiertos: supuestos.length, preguntados: 1, resueltos: 1 });

    // The mandante answers it in Pendientes (an aclaración that answers the consulta): the assumption leaves the open list.
    aclaraciones.add(P, { reference: '21', date: '2026-12-19', text: 'La altura libre es 2,50 m.', origin: 'propia', queryId: idAltura, queryLabel: altura.pregunta, stillOpen: false, links: [] });
    result = clasificarSupuestos(supuestos, state, pendientes.get(P), aclaraciones.get(P).items);
    expect(result.items.find((item) => item.supuesto.id === altura.id)?.estado).toBe('resuelto');
    expect(result.cuenta).toEqual({ abiertos: supuestos.length - 1, preguntados: 0, resueltos: 2 });
  });

  it('keeps an assumption open when the answer says something is still undefined, and when the consulta is marked resolved it closes', () => {
    const pendientes = createLocalStoragePendientesStore(window.localStorage);
    const aclaraciones = createLocalStorageAclaracionesStore(window.localStorage);
    const id = pendientes.addCustom(P, altura.pregunta)!;
    const state = { ...EMPTY_REVISION, preguntados: { [altura.id]: id } };
    aclaraciones.add(P, { reference: '22', date: '2026-12-19', text: 'Se define en la próxima circular.', origin: 'propia', queryId: id, queryLabel: null, stillOpen: true, links: [] });
    expect(clasificarSupuestos(supuestos, state, pendientes.get(P), aclaraciones.get(P).items).items.find((item) => item.supuesto.id === altura.id)?.estado).toBe('preguntado');
    pendientes.setResolved(P, id, true);
    expect(clasificarSupuestos(supuestos, state, pendientes.get(P), aclaraciones.get(P).items).items.find((item) => item.supuesto.id === altura.id)?.estado).toBe('resuelto');
  });

  it('opens an assumption again when its consulta is deleted from Pendientes', () => {
    const pendientes = createLocalStoragePendientesStore(window.localStorage);
    const id = pendientes.addCustom(P, gg.pregunta)!;
    const state = { ...EMPTY_REVISION, preguntados: { [gg.id]: id } };
    expect(clasificarSupuestos(supuestos, state, pendientes.get(P), []).cuenta.preguntados).toBe(1);
    pendientes.removeCustom(P, id);
    const after = clasificarSupuestos(supuestos, state, pendientes.get(P), []);
    expect(after.cuenta.preguntados).toBe(0);
    expect(after.items.find((item) => item.supuesto.id === gg.id)?.estado).toBe('abierto');
  });

  it('does not count a discarded assumption, and a resolved one wins over a discarded one', () => {
    const state = { ...EMPTY_REVISION, descartados: [altura.id, gg.id], resueltos: [gg.id] };
    const result = clasificarSupuestos(supuestos, state, { edits: {}, resolved: [], custom: [] }, []);
    expect(result.items.find((item) => item.supuesto.id === altura.id)?.estado).toBe('descartado');
    expect(result.items.find((item) => item.supuesto.id === gg.id)?.estado).toBe('resuelto');
    expect(result.cuenta.abiertos).toBe(supuestos.length - 2);
    expect(result.cuenta.resueltos).toBe(1);
  });

  it('reads a saved review defensively', () => {
    expect(readRevision('no es json')).toEqual(EMPTY_REVISION);
    const read = readRevision(JSON.stringify({ rangos: { gg: { min: 30, max: 10 }, apu: 40 }, descartados: ['a', 'a', 3], preguntados: { x: 'y', z: 1 }, resueltos: 'no' }));
    expect(read.rangos.gg).toEqual(EMPTY_REVISION.rangos.gg);
    expect(read.rangos.apu).toBe(40);
    expect(read.descartados).toEqual(['a']);
    expect(read.preguntados).toEqual({ x: 'y' });
    expect(read.resueltos).toEqual([]);
  });

  it('is built from the rows too: a partida with a row but no height is not asked', () => {
    const sinAltura = buildRevision(cleanInput({ conditions: [condition('c-x', 'Muro', 'linear')], rows: [row('c-x', 'Muro', 'a.SM', 5)] }));
    expect(sinAltura.supuestos.find((item) => item.id.startsWith('sup:altura:'))).toBeUndefined();
  });
});

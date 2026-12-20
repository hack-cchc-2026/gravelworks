// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Aclaracion } from '../pendientes/aclaraciones/store';
import type { Apu } from '../presupuesto/apu';
import type { MaterialItem } from '../materiales/store';
import { addDays } from '../resumen/days';
import { buildRevision } from './engine';
import {
  aclaracionesSinAplicar,
  conteosEntreRevisiones,
  espesorVersusVolumen,
  fechasImposibles,
  gastosFueraDeRango,
  partidasSinPrecio,
  planoVersusMateriales,
  precioLejosDelApu,
  revisionesSumadas,
  unidadesMezcladas,
} from './inconsistencias';
import { alturasAsumidas, cotizacionesSinEspecificar, fechasSinDato, materialesSinEspecificar, porcentajesPorOmision, preciosDeEjemplo } from './supuestos';
import { cleanInput, condition, gestion, page, row, takeoff, TODAY } from './testData';
import { registrarFuenteCruces, hallazgosDeCruces } from './cruces';
import type { Hallazgo } from './types';
import { REFERENCE_ORIGIN } from '../presupuesto/examples';
import type { QuoteRequest } from '../cotizaciones/model';

const material = (patch: Partial<MaterialItem> = {}): MaterialItem => ({
  id: 'm-1', conditionId: 'c-losa', qkey: 'volume.M3', name: 'Hormigón', kind: 'estructural', grade: 'G25', brand: '', model: '', color: '', unit: 'm³', rate: 1, ...patch,
});

describe('inconsistencias: plano contra materiales', () => {
  const rows = [row('c-losa', 'Losa', 'volume.M3', 10)];
  const conditions = [condition('c-losa', 'Losa', 'area')];
  it('flags a measured partida with no material, only when Materiales is in use', () => {
    const used = planoVersusMateriales(cleanInput({ rows, conditions, materiales: { items: [material({ conditionId: 'c-otro' })], losses: {}, elements: {} } }));
    expect(used.map((item) => item.id)).toContain('inc:sin-material:c-losa');
    expect(planoVersusMateriales(cleanInput({ rows, conditions, materiales: { items: [], losses: {}, elements: {} } }))).toEqual([]);
  });
  it('flags a material whose partida is gone, and accepts one that hangs from a measured partida', () => {
    const orphan = planoVersusMateriales(cleanInput({ rows, conditions, materiales: { items: [material({ conditionId: 'c-borrada' })], losses: {}, elements: {} } }));
    expect(orphan.map((item) => item.id)).toContain('inc:material-huerfano:m-1');
    expect(planoVersusMateriales(cleanInput({ rows, conditions, materiales: { items: [material()], losses: {}, elements: {} } }))).toEqual([]);
  });
});

describe('inconsistencias: m² contra m³', () => {
  const conditions = [condition('c-losa', 'Losa', 'area', { height_in: 5.9055 })]; // 15 cm
  it('flags a volume that does not match the area times the thickness', () => {
    const rows = [row('c-losa', 'Losa', 'areaBackouts.SM', 100), row('c-losa', 'Losa', 'volume.M3', 20)];
    const found = espesorVersusVolumen(cleanInput({ rows, conditions }));
    expect(found).toHaveLength(1);
    expect(found[0]?.detalle).toContain('dan 15 m³');
  });
  it('accepts a volume that matches, and says nothing without a volume', () => {
    expect(espesorVersusVolumen(cleanInput({ rows: [row('c-losa', 'Losa', 'areaBackouts.SM', 100), row('c-losa', 'Losa', 'volume.M3', 15.1)], conditions }))).toEqual([]);
    expect(espesorVersusVolumen(cleanInput({ rows: [row('c-losa', 'Losa', 'areaBackouts.SM', 100)], conditions }))).toEqual([]);
  });
});

describe('inconsistencias: revisiones de una hoja', () => {
  const a = page('pa', 'A-101 Planta (rev. A)');
  const b = page('pb', 'A-101 Planta (rev. B)');
  it('flags two revisions that count at the same time, and stops when the old one is replaced', () => {
    expect(revisionesSumadas(cleanInput({ pages: [a, b] })).map((item) => item.id)).toEqual(['inc:revision-doble:a-101']);
    expect(revisionesSumadas(cleanInput({ pages: [a, b], superseded: ['pa'] }))).toEqual([]);
  });
  it('flags a count that changes between revisions, and a door more strongly than a column', () => {
    const conditions = [condition('c-p', 'Puertas', 'count'), condition('c-c', 'Pilares', 'count')];
    const takeoffs = new Map([
      ['pa', takeoff('pa', { 'c-p': 10, 'c-c': 4 })],
      ['pb', takeoff('pb', { 'c-p': 11, 'c-c': 5 })],
    ]);
    const found = conteosEntreRevisiones(cleanInput({ pages: [a, b], conditions, takeoffs }));
    expect(found.map((item) => [item.id, item.gravedad])).toEqual([
      ['inc:conteo:c-p:a-101', 'alta'],
      ['inc:conteo:c-c:a-101', 'media'],
    ]);
  });
  it('is quiet when the counts agree, or when the sheets are not revisions of each other', () => {
    const conditions = [condition('c-p', 'Puertas', 'count')];
    const same = new Map([['pa', takeoff('pa', { 'c-p': 10 })], ['pb', takeoff('pb', { 'c-p': 10 })]]);
    expect(conteosEntreRevisiones(cleanInput({ pages: [a, b], conditions, takeoffs: same }))).toEqual([]);
    const other = page('pc', 'A-102 Planta');
    const differ = new Map([['pa', takeoff('pa', { 'c-p': 10 })], ['pc', takeoff('pc', { 'c-p': 3 })]]);
    expect(conteosEntreRevisiones(cleanInput({ pages: [a, other], conditions, takeoffs: differ }))).toEqual([]);
  });
});

describe('inconsistencias: precios', () => {
  it('flags a measured partida with no price, one finding per partida, and not a priced or pending one', () => {
    const rows = [row('c-1', 'Muro', 'a.LM', 5), row('c-1', 'Muro', 'b.SM', 5), row('c-2', 'Losa', 'a.SM', 5), row('c-3', 'Pilar', 'a.EA', 5, { pending: 'Falta fijar la escala' })];
    const found = partidasSinPrecio(cleanInput({ rows, prices: { 'c-2|a.SM': 100 } }));
    expect(found.map((item) => item.id)).toEqual(['inc:sin-precio:c-1']);
    expect(found[0]?.detalle).toContain('2 cantidades');
  });
  const apu: Apu = { lines: [{ id: 'l', type: 'material', description: 'x', unit: 'm3', yield: 1, price: 100 }] };
  const rows = [row('c-1', 'Muro', 'volume.M3', 5)];
  it('flags a manual price more than 30 % away from the APU, and accepts one inside the range', () => {
    expect(precioLejosDelApu(cleanInput({ rows, apus: { 'c-1|volume.M3': apu }, prices: { 'c-1|volume.M3': 160 } })).map((item) => item.id)).toEqual(['inc:apu:c-1|volume.M3']);
    expect(precioLejosDelApu(cleanInput({ rows, apus: { 'c-1|volume.M3': apu }, prices: { 'c-1|volume.M3': 120 } }))).toEqual([]);
    expect(precioLejosDelApu(cleanInput({ rows, apus: { 'c-1|volume.M3': apu }, prices: { 'c-1|volume.M3': 100 } }))).toEqual([]);
  });
  it('uses the range the person set', () => {
    const wide = { gg: { min: 8, max: 20 }, utilidades: { min: 5, max: 15 }, apu: 80 };
    expect(precioLejosDelApu(cleanInput({ rows, rangos: wide, apus: { 'c-1|volume.M3': apu }, prices: { 'c-1|volume.M3': 160 } }))).toEqual([]);
  });
});

describe('inconsistencias: gastos generales y utilidades', () => {
  const settings = (gg: number, utilidades: number) => ({ settings: { gg, utilidades, imprevistos: 0, areaKey: null }, saved: true });
  it('flags a value outside the range and accepts one inside, with an editable range', () => {
    expect(gastosFueraDeRango(cleanInput({ presupuesto: settings(35, 10) })).map((item) => item.id)).toEqual(['inc:rango:gg']);
    expect(gastosFueraDeRango(cleanInput({ presupuesto: settings(15, 2) })).map((item) => item.id)).toEqual(['inc:rango:utilidades']);
    expect(gastosFueraDeRango(cleanInput({ presupuesto: settings(15, 10) }))).toEqual([]);
    expect(gastosFueraDeRango(cleanInput({ presupuesto: settings(35, 10), rangos: { gg: { min: 10, max: 40 }, utilidades: { min: 5, max: 15 }, apu: 30 } }))).toEqual([]);
  });
});

describe('inconsistencias: fechas de Gestión', () => {
  it('flags consultas after the close, and answers after it', () => {
    const state = gestion();
    state.fechas.consultas = addDays(TODAY, 20);
    state.fechas.respuestas = addDays(TODAY, 25);
    state.boletas = [];
    expect(fechasImposibles(cleanInput({ gestion: state })).map((item) => item.id)).toEqual(['inc:fecha:consultas', 'inc:fecha:respuestas']);
  });
  it('flags a boleta that expires before the minimum validity, and not one that fits', () => {
    const state = gestion();
    state.boletas = [{ ...state.boletas[0]!, vigenciaExigida: 60, vigenciaMinima: null, emision: addDays(TODAY, 0), duracion: 30, vencimiento: null, extensiones: [] }];
    expect(fechasImposibles(cleanInput({ gestion: state })).map((item) => item.id)).toEqual([`inc:fecha:boleta:${state.boletas[0]!.id}`]);
    // The sample boleta expires 55 days after the close and the bases ask 60: it is the same finding.
    expect(fechasImposibles(cleanInput({ gestion: gestion() })).map((item) => item.id)).toEqual(['inc:fecha:boleta:ej-boleta-1']);
    const fits = gestion();
    fits.boletas = [{ ...fits.boletas[0]!, vencimiento: addDays(TODAY, 90) }];
    expect(fechasImposibles(cleanInput({ gestion: fits }))).toEqual([]);
    expect(fechasImposibles(cleanInput())).toEqual([]);
  });
});

describe('inconsistencias: unidades', () => {
  it('flags the same material in two units inside one partida, and not in two partidas', () => {
    const conditions = [condition('c-losa', 'Losa', 'area'), condition('c-muro', 'Muro', 'linear')];
    const items = [material({ id: 'a', unit: 'm³' }), material({ id: 'b', unit: 'kg' }), material({ id: 'c', conditionId: 'c-muro', unit: 'kg' })];
    expect(unidadesMezcladas(cleanInput({ conditions, materiales: { items, losses: {}, elements: {} } })).map((item) => item.id)).toHaveLength(1);
    expect(unidadesMezcladas(cleanInput({ conditions, materiales: { items: [items[0]!, items[2]!], losses: {}, elements: {} } }))).toEqual([]);
  });
});

describe('inconsistencias: aclaraciones sin aplicar', () => {
  const aclaracion = (applied: Aclaracion['links'][number]['applied'] = null, to = 7.0866): Aclaracion => ({
    id: 'acl-1', reference: '9', date: TODAY, text: '', origin: 'otro', queryId: null, queryLabel: null, stillOpen: false, createdAt: '',
    links: [{ conditionId: 'c-losa', conditionName: 'Losa', cambio: { kind: 'dimension', column: 'height_in', to }, applied }],
  });
  const conditions = [condition('c-losa', 'Losa', 'area', { height_in: 5.9055 })];
  it('flags an answer that changes a dimension the partida still has', () => {
    expect(aclaracionesSinAplicar(cleanInput({ conditions, aclaraciones: { items: [aclaracion()] } })).map((item) => item.id)).toEqual(['inc:aclaracion:acl-1:0']);
  });
  it('is quiet once it was applied or the partida already has the value', () => {
    expect(aclaracionesSinAplicar(cleanInput({ conditions, aclaraciones: { items: [aclaracion({ at: '', from: 1, rows: [] })] } }))).toEqual([]);
    expect(aclaracionesSinAplicar(cleanInput({ conditions, aclaraciones: { items: [aclaracion(null, 5.9055)] } }))).toEqual([]);
  });
});

describe('supuestos', () => {
  it('asks the height of a vertical partida that no aclaración confirms, with the effect of 10 cm', () => {
    const conditions = [condition('c-p', 'Pilar 30×30', 'count', { height_in: 94.488 })];
    const rows = [row('c-p', 'Pilar', 'volume.M3', 10, { kind: 'count' })];
    const found = alturasAsumidas(cleanInput({ conditions, rows, prices: { 'c-p|volume.M3': 100_000 } }));
    expect(found).toHaveLength(1);
    expect(found[0]?.impacto).toContain('$41.667');
    expect(found[0]?.pregunta).toContain('altura libre');
    const confirmed = { items: [{ id: 'a', reference: '1', date: TODAY, text: '', origin: 'otro', queryId: null, queryLabel: null, stillOpen: false, createdAt: '', links: [{ conditionId: 'c-p', conditionName: 'Pilar', cambio: { kind: 'dimension', column: 'height_in', to: 98 }, applied: null }] }] } as const;
    expect(alturasAsumidas(cleanInput({ conditions, rows, aclaraciones: confirmed as never }))).toEqual([]);
  });
  it('asks overheads and profit only while nobody saved them', () => {
    const rows = [row('c-1', 'Muro', 'a.SM', 100)];
    const prices = { 'c-1|a.SM': 1000 };
    const open = porcentajesPorOmision(cleanInput({ rows, prices, presupuesto: { settings: { gg: 15, utilidades: 10, imprevistos: 0, areaKey: null }, saved: false } }));
    expect(open.map((item) => item.id)).toEqual(['sup:porcentaje:gg', 'sup:porcentaje:utilidades']);
    expect(open[0]?.impacto).toContain('Si cambia un punto');
    expect(porcentajesPorOmision(cleanInput({ rows, prices }))).toEqual([]);
  });
  const request = (specs: string[]): QuoteRequest => ({
    id: 'r1', kind: 'materiales', name: 'Cerámica', closingDate: TODAY, confirmBy: TODAY, responseDeadline: TODAY,
    items: specs.map((spec, index) => ({ id: `i${index}`, description: `Ítem ${index}`, spec, unit: 'm²', quantity: 10, link: null })),
    invitees: [],
  });
  it('asks the specification of a quote item that says «Falta especificar», and not one that has it', () => {
    const found = cotizacionesSinEspecificar(cleanInput({ cotizaciones: { requests: [request(['', 'Esmaltada 45 x 45'])] } }));
    expect(found.map((item) => item.id)).toEqual(['sup:cotizacion:r1:i0']);
    expect(found[0]?.pregunta).toBe('¿Cuál es la especificación de «Ítem 0» (formato, marca de referencia y calidad)?');
  });
  it('asks one question while no material was declared, and one per material without its grade', () => {
    const rows = [row('c-1', 'Muro', 'a.SM', 100)];
    expect(materialesSinEspecificar(cleanInput({ rows, materiales: { items: [], losses: {}, elements: {} } })).map((item) => item.id)).toEqual(['sup:materiales-vacios']);
    expect(materialesSinEspecificar(cleanInput({ materiales: { items: [], losses: {}, elements: {} } }))).toEqual([]);
    const sinGrado = materialesSinEspecificar(cleanInput({ rows, materiales: { items: [material({ grade: '' }), material({ id: 'm-2' })], losses: {}, elements: {} } }));
    expect(sinGrado.map((item) => item.id)).toEqual(['sup:material:m-1']);
  });
  it('asks the price of a row that comes from an APU of reference', () => {
    const apu: Apu = { origin: REFERENCE_ORIGIN, lines: [{ id: 'l', type: 'material', description: 'x', unit: 'm3', yield: 1, price: 100 }] };
    const rows = [row('c-1', 'Muro', 'volume.M3', 10)];
    expect(preciosDeEjemplo(cleanInput({ rows, apus: { 'c-1|volume.M3': apu }, prices: { 'c-1|volume.M3': 100 } })).map((item) => item.id)).toEqual(['sup:precio-ejemplo:c-1|volume.M3']);
    expect(preciosDeEjemplo(cleanInput({ rows, apus: { 'c-1|volume.M3': { lines: apu.lines } }, prices: { 'c-1|volume.M3': 100 } }))).toEqual([]);
  });
  it('asks the dates that Gestión lacks once it is in use', () => {
    const state = gestion();
    state.fechas.cierre = null;
    state.boletas = [{ ...state.boletas[0]!, vigenciaExigida: null, vigenciaMinima: null }];
    expect(fechasSinDato(cleanInput({ gestion: state })).map((item) => item.id)).toEqual(['sup:fecha:cierre', 'sup:fecha:boleta']);
    expect(fechasSinDato(cleanInput({ gestion: gestion() }))).toEqual([]);
  });
});

describe('el motor y el cruce de especialidades', () => {
  it('lists the most serious first and never repeats an id', () => {
    const rows = [row('c-1', 'Muro', 'a.SM', 100)];
    const { inconsistencias } = buildRevision(cleanInput({ rows, pages: [page('pa', 'A-1 (rev. A)'), page('pb', 'A-1 (rev. B)')] }));
    expect(inconsistencias.map((item) => item.gravedad)).toEqual(['alta', 'media']);
    const again = { ...inconsistencias[0]! };
    expect(buildRevision(cleanInput({ rows, pages: [page('pa', 'A-1 (rev. A)'), page('pb', 'A-1 (rev. B)')] }), [again]).inconsistencias).toHaveLength(2);
  });
  it('adds what a registered source of crossings finds, and survives one that fails', () => {
    const cruce: Hallazgo = { tipo: 'inconsistencia', id: 'cruce:1', gravedad: 'alta', titulo: 'Cota de arquitectura contra pavimentación', detalle: 'No calza.', origen: { modulo: 'capas', ref: 'Eje 3' }, enlace: '/x', ubicacion: { hojaId: 'pa', x: 0.2, y: 0.4 } };
    const stopOk = registrarFuenteCruces('t-ok', () => [cruce]);
    const stopBad = registrarFuenteCruces('t-bad', () => {
      throw new Error('falla');
    });
    expect(hallazgosDeCruces('p-1')).toEqual([cruce]);
    expect(buildRevision(cleanInput(), hallazgosDeCruces('p-1')).inconsistencias[0]?.origen.modulo).toBe('capas');
    stopOk();
    stopBad();
    expect(hallazgosDeCruces('p-1')).toEqual([]);
  });
});

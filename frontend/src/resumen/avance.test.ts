import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ejemploBoleta } from '../boleta/ejemplo';
import { boleta, documento, extension } from '../boleta/testData';
import type { ItemRow } from '../itemizado/rows';
import type { MaterialListLine } from '../materiales/materialLines';
import type { QuoteItem } from '../cotizaciones/model';
import { areaDeLaTarea, AREA_ORDER, calcularAvance, cuentasDeMateriales, cuentasDePrecios, avanceDelEstudio, NO_APLICA, respaldosDe, type AvanceInput } from './avance';
import { addDays } from './days';
import { saveSnapshot } from './snapshot';
import { setGestionBridge, type GestionData } from './sources/gestion';
import { gastosSource, notasSource, similaresSource } from './sources/modulos';
import { originText } from '../comparables/similar';
import { makeBar } from './types';

const TODAY = '2026-12-18';
const NONE: AvanceInput = {
  projectId: 'p-1',
  today: TODAY,
  cubicaciones: null,
  precios: null,
  respaldadas: null,
  materiales: null,
  cotizadas: null,
  cotizaciones: null,
  gestion: null,
  entregables: null,
  consultas: null,
  aclaraciones: null,
  gastos: null,
  notas: null,
};

const gestion = (extra: Partial<GestionData> = {}, fechas: Partial<GestionData['fechas']> = {}): GestionData => ({
  fechas: { cierre: null, consultas: null, respuestas: null, visita: null, boletaVence: null, ...fechas },
  equipo: [],
  tareas: [],
  boletas: [],
  ...extra,
});
const tarea = (id: string, area: string, extra: Partial<GestionData['tareas'][number]> = {}) => ({ id, titulo: id, area, responsableId: null, fecha: null, estado: 'pendiente', entregado: '', ...extra });

const frente = (input: AvanceInput, id: string) => {
  const found = calcularAvance(input).porFrente.find((item) => item.id === id);
  if (!found) throw new Error(`no front ${id}`);
  return found;
};
const area = (input: AvanceInput, id: string) => calcularAvance(input).porArea.find((item) => item.id === id)!;

beforeEach(() => {
  localStorage.clear();
  setGestionBridge({ read: () => null, writer: null });
});
afterEach(() => {
  localStorage.clear();
  setGestionBridge(null);
});

describe('calcularAvance, without data', () => {
  it('says «Sin iniciar» in every front, with no percent, and has no total', () => {
    const avance = calcularAvance(NONE);
    expect(avance.total).toBeNull();
    expect(avance.porFrente.map((item) => item.id)).toEqual(['cubicaciones', 'materiales', 'precios', 'estudio-precios', 'cotizaciones', 'gantt', 'preguntas', 'gastos', 'notas', 'boleta']);
    for (const item of avance.porFrente) {
      expect(item).toMatchObject({ estado: 'sin-iniciar', percent: null, badge: null, fraction: 0 });
      expect(item.detail).not.toMatch(/0 ?%/);
    }
  });

  it('has all nine areas of a proposal, each to begin and none «no aplica» without bases', () => {
    const areas = calcularAvance(NONE).porArea;
    expect(areas.map((item) => item.id)).toEqual([...AREA_ORDER]);
    expect(areas.map((item) => item.label)).toContain('Prevención de riesgos');
    expect(areas.every((item) => item.estado === 'sin-iniciar' && item.percent === null)).toBe(true);
  });
});

describe('the fronts', () => {
  it('Cubicaciones: sheets with a measurement out of the total, rounded down, and no 0 %', () => {
    expect(frente({ ...NONE, cubicaciones: makeBar(2, 3) }, 'cubicaciones')).toMatchObject({ estado: 'avance', percent: 66, detail: '2 de 3 hojas con medición.', to: '/projects/p-1' });
    expect(frente({ ...NONE, cubicaciones: makeBar(3, 3) }, 'cubicaciones').percent).toBe(100);
    expect(frente({ ...NONE, cubicaciones: makeBar(1, 400) }, 'cubicaciones').percent).toBe(1);
    expect(frente({ ...NONE, cubicaciones: makeBar(0, 3) }, 'cubicaciones')).toMatchObject({ estado: 'sin-iniciar', percent: null, detail: 'Ninguna de las 3 hojas tiene medición.' });
  });

  it('Precios unitarios: partidas with a price or an APU', () => {
    expect(frente({ ...NONE, precios: makeBar(4, 13) }, 'precios')).toMatchObject({ estado: 'avance', percent: 30, detail: '4 de 13 filas del itemizado con precio o con APU.', to: '/projects/p-1/presupuesto' });
    expect(frente({ ...NONE, precios: makeBar(0, 13) }, 'precios').estado).toBe('sin-iniciar');
  });

  it('counts a row with an APU as priced, and backs it by an APU, a quote or similar projects', () => {
    const row = (key: string) => ({ key }) as ItemRow;
    const rows = [row('a'), row('b'), row('c'), row('d')];
    const { precios, respaldadas } = cuentasDePrecios(rows, { a: 1000 }, new Set(['b']), [new Set(['c']), new Set(['a', 'zz'])]);
    // a has a price; b an APU. Backed: b (APU), c (quote), a (similar projects).
    expect(precios).toEqual({ done: 2, total: 4 });
    expect(respaldadas).toEqual({ done: 3, total: 4 });
    expect(cuentasDePrecios([], {}, new Set(), [])).toEqual({ precios: null, respaldadas: null });
  });

  it('Estudio de precios: partidas whose price has support out of the total', () => {
    expect(frente({ ...NONE, precios: makeBar(5, 13), respaldadas: makeBar(2, 13) }, 'estudio-precios')).toMatchObject({
      estado: 'avance',
      percent: 15,
      detail: '2 de 13 filas respaldadas (cotización, APU o proyectos similares).',
    });
    expect(frente({ ...NONE, precios: makeBar(5, 13), respaldadas: makeBar(0, 13) }, 'estudio-precios')).toMatchObject({ estado: 'sin-iniciar', percent: null });
  });

  it('Listado de materiales: specified out of the total, naming up to two that are missing', () => {
    const lines = (faltan: number) => Array.from({ length: 6 }, (_, index) => ({ material: index < faltan ? `Material ${index + 1}` : `Listo ${index}`, specified: index >= faltan })) as MaterialListLine[];
    const { materiales } = cuentasDeMateriales(lines(4), []);
    expect(materiales.bar).toEqual({ done: 2, total: 6 });
    expect(materiales.faltan).toEqual(['Material 1', 'Material 2']);
    const row = frente({ ...NONE, materiales }, 'materiales');
    expect(row).toMatchObject({ estado: 'avance', percent: 33, to: '/projects/p-1/materiales' });
    expect(row.detail).toBe('2 de 6 materiales especificados · faltan: Material 1, Material 2 y 2 más.');
    expect(frente({ ...NONE, materiales: cuentasDeMateriales(lines(1), []).materiales }, 'materiales').detail).toBe('5 de 6 materiales especificados · faltan: Material 1.');
    expect(frente({ ...NONE, materiales: cuentasDeMateriales([], []).materiales }, 'materiales').estado).toBe('sin-iniciar');
  });

  it('counts the materials that already are an item of a request', () => {
    const line = { material: 'Hormigón', specification: 'G25', specified: true, unit: 'm³' } as MaterialListLine;
    const item = { id: 'i', description: 'Hormigón', spec: 'G25', unit: 'm³', quantity: 1, link: null } as QuoteItem;
    expect(cuentasDeMateriales([line, { ...line, material: 'Acero' }], [item]).cotizadas).toEqual({ done: 1, total: 2 });
  });

  it('Cotizaciones: answers with a price out of the sent ones, and those past due without an answer', () => {
    const invitee = (status: string, priced: number, confirmBy = '2026-12-30') => ({ status, confirmBy, pricedItemIds: Array.from({ length: priced }, (_, i) => `i${i}`) });
    const cotizaciones = { requests: [{ itemIds: ['i0'], invitees: [invitee('cotizo', 1), invitee('cotizo', 1), invitee('invitado', 0, '2026-12-01')] }] };
    const row = frente({ ...NONE, cotizaciones, cotizadas: makeBar(3, 4) }, 'cotizaciones');
    expect(row).toMatchObject({ estado: 'avance', percent: 66, to: '/projects/p-1/cotizaciones' });
    expect(row.detail).toBe('3 de 4 materiales pedidos · 2 de 3 con precio · 1 vencida sin respuesta.');
    expect(frente({ ...NONE, cotizaciones: { requests: [{ itemIds: ['i0'], invitees: [invitee('invitado', 0)] }] } }, 'cotizaciones').estado).toBe('sin-iniciar');
    expect(frente(NONE, 'cotizaciones').detail).toBe('Pide cotizaciones a proveedores y contratistas.');
  });

  it('Carta Gantt: tasks with a date out of the total, and the next key date', () => {
    const data = gestion({ tareas: [tarea('a', 'Estudios', { fecha: '2026-12-20' }), tarea('b', 'Estudios'), tarea('c', 'Legal', { fecha: '2026-12-22' }), tarea('d', 'Legal')] }, { cierre: '2027-01-02', consultas: '2026-12-21', visita: '2026-12-10' });
    const row = frente({ ...NONE, gestion: data }, 'gantt');
    expect(row).toMatchObject({ estado: 'avance', percent: 50, to: '/projects/p-1/gestion' });
    expect(row.detail).toBe('2 de 4 tareas con fecha · próxima: cierre de consultas, 21-12-2026.');
    expect(frente({ ...NONE, gestion: gestion({ tareas: [tarea('a', 'Legal')] }) }, 'gantt')).toMatchObject({ estado: 'sin-iniciar', percent: null });
    expect(frente({ ...NONE, gestion: gestion() }, 'gantt').detail).toBe('Crea las tareas del estudio con sus fechas.');
  });

  it('Preguntas y respuestas: the queries answered out of those written, or the answers registered', () => {
    const aclaraciones = { total: 3, open: 1 };
    const row = frente({ ...NONE, consultas: { registradas: 5, respondidas: 2 }, aclaraciones }, 'preguntas');
    expect(row).toMatchObject({ estado: 'avance', percent: 40, to: '/projects/p-1/pendientes?vista=aclaraciones' });
    expect(row.detail).toBe('2 de 5 consultas respondidas · 1 respuesta con algo abierto.');
    expect(frente({ ...NONE, aclaraciones }, 'preguntas')).toMatchObject({ percent: 66, detail: '3 respuestas del mandante registradas, 1 con algo abierto.' });
    expect(frente({ ...NONE, consultas: { registradas: 2, respondidas: 0 } }, 'preguntas')).toMatchObject({ estado: 'sin-iniciar', percent: null });
    expect(frente({ ...NONE, aclaraciones: { total: 0, open: 0 } }, 'preguntas').estado).toBe('sin-iniciar');
  });

  it('Gastos generales and Notas al presupuesto: «Sin iniciar» with their link until the module has something', () => {
    expect(frente(NONE, 'gastos')).toMatchObject({ estado: 'sin-iniciar', percent: null, to: '/projects/p-1/gastos' });
    expect(frente(NONE, 'notas')).toMatchObject({ estado: 'sin-iniciar', percent: null, to: '/projects/p-1/notas' });
    expect(gastosSource.read('p-1')).toBeNull();
    expect(notasSource.read('p-1')).toBeNull();
  });

  it('reads Gastos generales from its saved rows: the ones with their own price out of all of them, examples apart', () => {
    const fila = (id: string, extra: object) => ({ id, group: 'personal', name: id, quantity: 1, unit: 'mes', months: 2, price: 100, example: false, ...extra });
    localStorage.setItem('gw:gastos:p-1', JSON.stringify({ rows: [fila('a', {}), fila('b', { example: true }), fila('c', { price: null }), fila('d', {})], useDetail: false }));
    expect(gastosSource.read('p-1')).toEqual({ done: 2, total: 4, detail: '2 de 4 filas con precio propio · 1 fila sigue con valores de ejemplo · 1 fila sin precio.' });
    expect(frente({ ...NONE, gastos: gastosSource.read('p-1') }, 'gastos')).toMatchObject({ estado: 'avance', percent: 50 });
    // Only the template, nothing touched: it is not progress yet.
    localStorage.setItem('gw:gastos:p-1', JSON.stringify({ rows: [fila('a', { example: true }), fila('b', { example: true })], useDetail: false }));
    const ejemplo = frente({ ...NONE, gastos: gastosSource.read('p-1') }, 'gastos');
    expect(ejemplo).toMatchObject({ estado: 'sin-iniciar', percent: null, detail: '2 filas siguen con valores de ejemplo: ajústalas a tu obra.' });
  });

  it('reads Notas al presupuesto from its saved notes: the complete ones, without a field left in brackets', () => {
    const nota = (id: string, section: string, text: string) => ({ id, section, title: id, text, link: null, fromTemplate: true });
    localStorage.setItem('gw:notas:p-1', JSON.stringify({ items: [nota('a', 'generales', 'Validez de 30 días.'), nota('b', 'tecnicas', 'Plazo de [30] días.'), nota('c', 'tecnicas', '')] }));
    expect(notasSource.read('p-1')).toEqual({ done: 1, total: 3, detail: '1 de 3 notas completas · 2 técnicas y 1 general.' });
    expect(frente({ ...NONE, notas: notasSource.read('p-1') }, 'notas')).toMatchObject({ estado: 'avance', percent: 33 });
  });

  it('reads the rows priced with similar projects from the origin of their APU', () => {
    const lines = [{ id: 'l1', type: 'material', description: 'Hormigón', unit: 'm3', yield: 1, price: 100 }];
    localStorage.setItem('gw:apu:p-1', JSON.stringify({ apus: { 'a': { lines, origin: originText(3) }, 'b': { lines }, 'c': { lines, origin: 'Referencia: edificio habitacional, ejemplo' } } }));
    expect(similaresSource.read('p-1')).toEqual(['a']);
    const { apuKeys, respaldos } = respaldosDe('p-1');
    expect([...apuKeys].sort()).toEqual(['a', 'b', 'c']);
    expect(respaldos.some((keys) => keys.has('a'))).toBe(true);
  });
});

describe('the front of the boleta de garantía', () => {
  const cierre = addDays(TODAY, 15);
  const conBoletas = (...boletas: ReturnType<typeof boleta>[]) => ({ ...NONE, gestion: gestion({ boletas }, { cierre }) });

  it('says «Sin iniciar» without boletas, and asks to register it', () => {
    expect(frente(NONE, 'boleta')).toMatchObject({ estado: 'sin-iniciar', badge: null, to: '/projects/p-1/gestion' });
    expect(frente({ ...NONE, gestion: gestion() }, 'boleta').detail).toContain('Registra la boleta');
  });

  it('shows the state, the expiry against the minimum validity and the extensions of the sample', () => {
    const row = frente(conBoletas(ejemploBoleta(TODAY, cierre)), 'boleta');
    expect(row).toMatchObject({ estado: 'avance', percent: null, badge: { text: 'Emitida', tone: 'warning' } });
    expect(row.detail).toBe(`vence ${vence(addDays(cierre, 55))}, 5 días antes de la vigencia mínima (${vence(addDays(cierre, 60))}) · 1 extensión solicitada.`);
  });

  it('is in danger when nothing fixes a short expiry, and ok when it fits', () => {
    expect(frente(conBoletas(boleta('b', { estado: 'emitida', vencimiento: addDays(cierre, 50), vigenciaExigida: 60 })), 'boleta').badge).toEqual({ text: 'Emitida', tone: 'danger' });
    const fits = boleta('b', { estado: 'entregada', vencimiento: addDays(cierre, 70), vigenciaExigida: 60 });
    const row = frente(conBoletas(fits), 'boleta');
    expect(row.badge).toEqual({ text: 'Entregada', tone: 'ok' });
    expect(row.detail).toContain('cumple la vigencia mínima');
  });

  it('is fixed by an approved extension that has its letter', () => {
    const fixed = boleta('b', {
      estado: 'emitida',
      vencimiento: addDays(cierre, 50),
      vigenciaExigida: 60,
      extensiones: [extension('e', { estado: 'aprobada', nuevoVencimiento: addDays(cierre, 80) })],
      documentos: [documento('d', { tipo: 'extension', extensionId: 'e' })],
    });
    const row = frente(conBoletas(fixed), 'boleta');
    expect(row.badge?.tone).toBe('ok');
    expect(row.detail).toContain('1 extensión aprobada');
  });

  it('is still to begin while the boleta is to ask, and counts as done when given back', () => {
    expect(frente(conBoletas(boleta('b')), 'boleta')).toMatchObject({ estado: 'sin-iniciar', badge: { text: 'Por pedir' } });
    expect(frente(conBoletas(boleta('b', { estado: 'devuelta' })), 'boleta')).toMatchObject({ estado: 'avance', badge: { text: 'Devuelta', tone: 'ok' } });
  });

  it('says how many boletas there are when there are several', () => {
    const row = frente(conBoletas(boleta('a', { estado: 'emitida' }), boleta('b', { tipo: 'cumplimiento' })), 'boleta');
    expect(row.badge?.text).toBe('2 boletas');
  });
});

const vence = (day: string) => day.split('-').reverse().join('-');

describe('the areas', () => {
  it('knows the area of each task of Gestión by the names it offers, without repeating them', () => {
    expect(areaDeLaTarea('Estudios')).toBe('estudios');
    expect(areaDeLaTarea('Oficina técnica')).toBe('oficina');
    expect(areaDeLaTarea('Adquisiciones')).toBe('adquisiciones');
    expect(areaDeLaTarea('Contabilidad y finanzas')).toBe('contabilidad');
    expect(areaDeLaTarea('Legal')).toBe('legal');
    expect(areaDeLaTarea('Recursos humanos')).toBe('legal');
    expect(areaDeLaTarea('Gerencia')).toBeNull();
  });

  it('knows an area written by hand', () => {
    expect(areaDeLaTarea('Prevención de riesgos')).toBe('prevencion');
    expect(areaDeLaTarea('prevencion')).toBe('prevencion');
    expect(areaDeLaTarea('Calidad y ensayos')).toBe('calidad');
    expect(areaDeLaTarea('Visita a terreno')).toBe('terreno');
    expect(areaDeLaTarea('Cálculo estructural')).toBe('especialidades');
    expect(areaDeLaTarea('Instalaciones eléctricas')).toBe('especialidades');
    expect(areaDeLaTarea('Subcontratos')).toBe('adquisiciones');
    expect(areaDeLaTarea('Otra cosa')).toBeNull();
  });

  const bases = gestion(
    {
      equipo: [{ id: 'p1', nombre: 'Ana', area: 'Calidad' }],
      tareas: [tarea('a', 'Legal', { estado: 'entregada', entregado: 'x' }), tarea('b', 'Legal'), tarea('c', 'Prevención de riesgos'), tarea('d', 'Oficina técnica', { fecha: '2026-12-30' })],
    },
    { visita: '2026-12-10' },
  );

  it('measures an area by its tasks, its deliverables and its fronts', () => {
    const entregables = { items: [{ vencimiento: null, estado: 'listo' as const, sobre: 'administrativo' as const, responsableId: null }, { vencimiento: null, estado: 'pendiente' as const, sobre: 'administrativo' as const, responsableId: null }] };
    const legal = area({ ...NONE, gestion: bases, entregables }, 'legal');
    expect(legal).toMatchObject({ estado: 'avance', percent: 50 });
    expect(legal.detail).toBe('1 de 2 tareas entregadas · 1 de 2 entregables listos.');
  });

  it('takes the area of a deliverable from its person in charge', () => {
    const entregables = { items: [{ vencimiento: null, estado: 'entregado' as const, sobre: 'administrativo' as const, responsableId: 'p1' }] };
    expect(area({ ...NONE, gestion: bases, entregables }, 'calidad')).toMatchObject({ estado: 'avance', percent: 100 });
  });

  it('says «Sin iniciar» for an area with tasks but none done, and never a 0 %', () => {
    expect(area({ ...NONE, gestion: bases }, 'prevencion')).toMatchObject({ estado: 'sin-iniciar', percent: null, detail: '0 de 1 tarea entregada.' });
  });

  it('puts a front in its area: the study fronts in Estudios y presupuesto, materials and quotes in Adquisiciones', () => {
    const input = { ...NONE, cubicaciones: makeBar(1, 2), precios: makeBar(1, 2), respaldadas: makeBar(1, 2), materiales: { bar: makeBar(1, 2), faltan: ['A'] }, cotizaciones: { requests: [{ itemIds: ['x'], invitees: [{ status: 'cotizo', confirmBy: null, pricedItemIds: ['x'] }] }] } };
    expect(area(input, 'estudios')).toMatchObject({ estado: 'avance' });
    expect(area(input, 'estudios').detail).toBe('3 de 6 frentes con avance.');
    expect(area(input, 'adquisiciones').detail).toBe('2 de 2 frentes con avance.');
    expect(area(input, 'adquisiciones').percent).toBe(75);
    expect(area(input, 'contabilidad').estado).toBe('sin-iniciar');
  });

  it('marks the area of the visit by its date', () => {
    expect(area({ ...NONE, gestion: bases }, 'terreno')).toMatchObject({ estado: 'avance', percent: 100, detail: 'Visita hecha el 10-12-2026.' });
    const futura = gestion({ tareas: [tarea('a', 'Legal')] }, { visita: '2026-12-28' });
    expect(area({ ...NONE, gestion: futura }, 'terreno')).toMatchObject({ estado: 'sin-iniciar', percent: null, detail: 'Visita el 28-12-2026.' });
  });

  it('says «No aplica en estas bases» when the bases have things but none for the area, never a 0 %', () => {
    const especialidades = area({ ...NONE, gestion: bases }, 'especialidades');
    expect(especialidades).toMatchObject({ estado: 'no-aplica', percent: null });
    expect(especialidades.detail).toContain('Ninguna tarea ni entregable');
    expect(area({ ...NONE, gestion: bases }, 'calidad').estado).toBe('no-aplica');
    expect(NO_APLICA).toBe('No aplica en estas bases');
  });
});

describe('the total', () => {
  it('is the mean of the fronts, those without data counting as nothing done', () => {
    const avance = calcularAvance({ ...NONE, cubicaciones: makeBar(2, 2) });
    // 1 front done out of 10.
    expect(avance.total).toBe(10);
    expect(calcularAvance({ ...NONE, cubicaciones: makeBar(0, 2) }).total).toBeNull();
  });
});

describe('avanceDelEstudio(projectId)', () => {
  it('reads the saved modules of the project and the counts its summary kept', () => {
    localStorage.setItem('gw:gestion:p-1', JSON.stringify({ fechas: { cierre: addDays(TODAY, 15) }, equipo: [], tareas: [{ id: 't', titulo: 'T', area: 'Legal', responsableId: null, fecha: addDays(TODAY, 3), estado: 'pendiente', entregado: '' }], boletas: [] }));
    setGestionBridge(null);
    saveSnapshot('p-1', { sheets: 2, medir: makeBar(1, 2), presupuestar: makeBar(1, 4), precios: makeBar(1, 4), respaldadas: null, materiales: null, faltanMateriales: [], cotizadas: null, sinPrecio: 3, revisionNueva: null });
    const avance = avanceDelEstudio('p-1');
    expect(avance.porFrente.find((item) => item.id === 'cubicaciones')).toMatchObject({ percent: 50 });
    expect(avance.porFrente.find((item) => item.id === 'precios')).toMatchObject({ percent: 25 });
    expect(avance.porFrente.find((item) => item.id === 'gantt')).toMatchObject({ percent: 100 });
    expect(avance.total).toBeGreaterThan(0);
    expect(avance.porArea).toHaveLength(9);
  });

  it('gives no total and every front to begin for a project nobody opened', () => {
    const avance = avanceDelEstudio('otro');
    expect(avance.total).toBeNull();
    expect(avance.porFrente.every((item) => item.estado === 'sin-iniciar')).toBe(true);
  });
});

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { invitee, item as quoteItem, sampleRequest } from '../../cotizaciones/testData';
import { entregable } from '../../entregables/testData';
import { addDays } from '../../resumen/days';
import { HOY, ejemplo, persona, tarea } from '../testData';
import { boleta } from '../../boleta/testData';
import { EMPTY_STATE } from '../types';
import { SIN_RESPONSABLE } from '../vistas';
import {
  armarCronograma,
  estadoPorFecha,
  plazoTexto,
  rangoFechas,
  recortarTitulo,
  resumenTexto,
  COLA_DIAS,
  MAX_ATRAS_DIAS,
  MIN_DIAS,
  type Entrada,
} from './model';

const base = (extra: Partial<Entrada> = {}): Entrada => ({ fechas: EMPTY_STATE.fechas, boletas: [], equipo: [], tareas: [], entregables: [], solicitudes: [], ...extra });
const mas = (days: number) => addDays(HOY, days);

describe('estadoPorFecha', () => {
  it('is overdue before today, near to expire for 0 to 3 days and in progress after that', () => {
    expect(estadoPorFecha(mas(-1), HOY)).toBe('vencido');
    expect(estadoPorFecha(mas(0), HOY)).toBe('por-vencer');
    expect(estadoPorFecha(mas(3), HOY)).toBe('por-vencer');
    expect(estadoPorFecha(mas(4), HOY)).toBe('en-curso');
    expect(estadoPorFecha(null, HOY)).toBe('en-curso');
  });

  it('keeps the state of what is already closed, whatever its date', () => {
    expect(estadoPorFecha(mas(-9), HOY, 'entregado')).toBe('entregado');
    expect(estadoPorFecha(mas(1), HOY, 'listo')).toBe('listo');
  });

  it('writes the time left', () => {
    expect(plazoTexto('vencido', mas(-1), HOY)).toBe('Venció ayer');
    expect(plazoTexto('vencido', mas(-5), HOY)).toBe('Venció hace 5 días');
    expect(plazoTexto('por-vencer', mas(0), HOY)).toBe('Vence hoy');
    expect(plazoTexto('por-vencer', mas(1), HOY)).toBe('Vence mañana');
    expect(plazoTexto('en-curso', mas(9), HOY)).toBe('Vence en 9 días');
    expect(plazoTexto('listo', mas(9), HOY)).toBe('Listo');
    expect(plazoTexto('entregado', null, HOY)).toBe('Entregado');
    expect(plazoTexto('en-curso', null, HOY)).toBe('Sin fecha');
  });
});

describe('rangoFechas', () => {
  it('goes from today to the cierre plus the margin', () => {
    const range = rangoFechas([mas(5)], HOY, mas(20));
    expect(range).toEqual({ inicio: HOY, fin: mas(20 + COLA_DIAS), dias: 20 + COLA_DIAS + 1 });
  });

  it('starts at the first date when it is earlier than today', () => {
    expect(rangoFechas([mas(-4)], HOY, mas(10)).inicio).toBe(mas(-4));
  });

  it('never starts more than the limit before today', () => {
    expect(rangoFechas([mas(-90)], HOY, mas(10)).inicio).toBe(mas(-MAX_ATRAS_DIAS));
  });

  it('covers a date later than the cierre', () => {
    expect(rangoFechas([mas(30)], HOY, mas(10)).fin).toBe(mas(30 + COLA_DIAS));
  });

  it('has a minimum length when there is almost nothing', () => {
    const range = rangoFechas([], HOY, null);
    expect(range.inicio).toBe(HOY);
    expect(range.dias).toBe(MIN_DIAS);
  });
});

describe('armarCronograma: lanes', () => {
  const equipo = [persona('p1', 'Ana', 'Estudios'), persona('p2', 'Beto', 'Legal'), persona('p3', 'Carla', 'Gerencia')];

  it('makes a lane for the key dates, for each person with tasks, for nobody, for each envelope and for the requests', () => {
    const crono = armarCronograma(
      base({
        equipo,
        fechas: { ...EMPTY_STATE.fechas, cierre: mas(15), visita: mas(1) }, boletas: [boleta('b1', { emision: mas(10) })],
        tareas: [tarea('a', { responsableId: 'p1', fecha: mas(3) }), tarea('b', { responsableId: null, fecha: mas(4) }), tarea('c', { responsableId: 'fantasma', fecha: mas(5) })],
        entregables: [entregable('e1', { sobre: 'tecnico', vencimiento: mas(13) }), entregable('e2', { sobre: 'administrativo', vencimiento: mas(13) })],
        solicitudes: [sampleRequest()],
      }),
      HOY,
    );
    expect(crono.carriles.map((carril) => carril.id)).toEqual([
      'hitos',
      'persona:p1',
      'sin-responsable',
      'entregables:administrativo',
      'entregables:tecnico',
      'cotizaciones',
    ]);
    // Each lane says what it holds: its group above, its own name and a line under it.
    expect(crono.carriles.map((carril) => [carril.grupo, carril.etiqueta, carril.detalle])).toEqual([
      ['Gestión', 'Fechas clave', 'De la licitación'],
      ['Gestión', 'Ana', 'Tareas · Estudios'],
      ['Gestión', 'Sin responsable', 'Tareas sin persona asignada'],
      ['Entregables', 'Sobre administrativo', 'Vencimiento de cada entregable'],
      ['Entregables', 'Sobre técnico', 'Vencimiento de cada entregable'],
      ['Cotizaciones', 'Respuestas de proveedores', 'Plazo de cada solicitud de cotización'],
    ]);
    // A task of a person who is no longer in the team stays with the ones nobody has.
    expect(crono.carriles.find((carril) => carril.id === 'sin-responsable')?.items.map((i) => i.refId)).toEqual(['b', 'c']);
    expect(crono.carriles.find((carril) => carril.id === 'hitos')?.items.map((i) => i.titulo)).toEqual([
      'Visita a terreno',
      'Emisión de la boleta',
      'Cierre de la licitación',
    ]);
  });

  it('leaves out the people without tasks and the lanes without items', () => {
    const crono = armarCronograma(base({ equipo, tareas: [tarea('a', { responsableId: 'p2', fecha: mas(3) })] }), HOY);
    expect(crono.carriles.map((carril) => carril.id)).toEqual(['persona:p2']);
  });

  it('is empty with no data', () => {
    const crono = armarCronograma(base(), HOY);
    expect(crono.vacio).toBe(true);
    expect(crono.carriles).toEqual([]);
    expect(resumenTexto(crono)).toBe('Cronograma sin elementos.');
  });

  it('filters tasks and deliverables by person, and keeps the key dates and the requests', () => {
    const entrada = base({
      equipo,
      fechas: { ...EMPTY_STATE.fechas, cierre: mas(15) },
      tareas: [tarea('a', { responsableId: 'p1', fecha: mas(3) }), tarea('b', { responsableId: 'p2', fecha: mas(3) }), tarea('c', { responsableId: null, fecha: mas(3) })],
      entregables: [entregable('e1', { responsableId: 'p1', vencimiento: mas(8) }), entregable('e2', { responsableId: 'p2', vencimiento: mas(8) })],
      solicitudes: [sampleRequest()],
    });
    const ana = armarCronograma(entrada, HOY, 'p1');
    expect(ana.carriles.map((carril) => carril.id)).toEqual(['hitos', 'persona:p1', 'entregables:administrativo', 'cotizaciones']);
    expect(ana.todos.filter((i) => i.fuente === 'tarea' || i.fuente === 'entregable').map((i) => i.refId)).toEqual(['a', 'e1']);

    const nadie = armarCronograma(entrada, HOY, SIN_RESPONSABLE);
    expect(nadie.todos.filter((i) => i.fuente === 'tarea').map((i) => i.refId)).toEqual(['c']);
    expect(nadie.todos.filter((i) => i.fuente === 'entregable')).toEqual([]);
  });
});

describe('armarCronograma: items', () => {
  it('gives each source its states', () => {
    const crono = armarCronograma(
      base({
        equipo: [persona('p1', 'Ana', 'Estudios')],
        tareas: [
          tarea('vencida', { responsableId: 'p1', fecha: mas(-2), estado: 'solicitada' }),
          tarea('pronto', { responsableId: 'p1', fecha: mas(3), estado: 'en-curso' }),
          tarea('lejos', { responsableId: 'p1', fecha: mas(10) }),
          tarea('hecha', { responsableId: 'p1', fecha: mas(-5), estado: 'entregada', entregado: 'x.pdf' }),
        ],
        entregables: [
          entregable('ent-listo', { estado: 'listo', vencimiento: mas(-1) }),
          entregable('ent-entregado', { estado: 'entregado', vencimiento: mas(5) }),
          entregable('ent-tarde', { estado: 'en-preparacion', vencimiento: mas(-1) }),
        ],
      }),
      HOY,
    );
    const estado = (id: string) => crono.todos.find((i) => i.refId === id)?.estado;
    expect(estado('vencida')).toBe('vencido');
    expect(estado('pronto')).toBe('por-vencer');
    expect(estado('lejos')).toBe('en-curso');
    expect(estado('hecha')).toBe('entregado');
    expect(estado('ent-listo')).toBe('listo');
    expect(estado('ent-entregado')).toBe('entregado');
    expect(estado('ent-tarde')).toBe('vencido');
    expect(crono.cuentas).toEqual({ vencido: 2, 'por-vencer': 1, 'en-curso': 1, listo: 1, entregado: 2 });
  });

  it('draws an open task as a bar between today and its date, a delivered one as a point', () => {
    const crono = armarCronograma(
      base({
        equipo: [persona('p1', 'Ana', 'Estudios')],
        tareas: [
          tarea('futura', { responsableId: 'p1', fecha: mas(6) }),
          tarea('atrasada', { responsableId: 'p1', fecha: mas(-2) }),
          tarea('hoy', { responsableId: 'p1', fecha: mas(0) }),
          tarea('hecha', { responsableId: 'p1', fecha: mas(2), estado: 'entregada', entregado: 'x.pdf' }),
        ],
      }),
      HOY,
    );
    const of = (id: string) => crono.todos.find((i) => i.refId === id)!;
    expect(of('futura').forma).toBe('barra');
    expect(of('futura').pos).toMatchObject({ colDesde: crono.hoyCol, colHasta: crono.hoyCol + 6 });
    expect(of('atrasada').pos).toMatchObject({ colDesde: crono.hoyCol - 2, colHasta: crono.hoyCol });
    expect(of('hoy').forma).toBe('punto');
    expect(of('hecha').forma).toBe('punto');
  });

  it('writes the title inside a long bar and beside a short one', () => {
    const crono = armarCronograma(
      base({
        equipo: [persona('p1', 'Ana', 'Estudios')],
        fechas: { ...EMPTY_STATE.fechas, cierre: mas(20) },
        tareas: [tarea('larga', { responsableId: 'p1', fecha: mas(12) }), tarea('corta', { responsableId: 'p1', fecha: mas(2) }), tarea('atrasada', { responsableId: 'p1', fecha: mas(-1) })],
      }),
      HOY,
    );
    const etiqueta = (id: string) => crono.todos.find((i) => i.refId === id)?.pos?.etiqueta;
    expect(etiqueta('larga')).toBe('dentro');
    expect(etiqueta('corta')).toBe('der');
    expect(etiqueta('atrasada')).toBe('der');
  });

  it('a request is ready when every item has a price, otherwise it follows its deadline', () => {
    const completa = sampleRequest({ id: 'completa', items: [quoteItem('a', 'Cerámica')], invitees: [invitee('A', 'Proveedor A', 'cotizo', { a: 100 })] });
    const incompleta = sampleRequest({ id: 'incompleta', responseDeadline: mas(-1) });
    const crono = armarCronograma(base({ solicitudes: [completa, incompleta] }), HOY);
    expect(crono.todos.find((i) => i.refId === 'completa')).toMatchObject({ estado: 'listo', plazoTexto: 'Listo' });
    expect(crono.todos.find((i) => i.refId === 'incompleta')).toMatchObject({ estado: 'vencido', plazoTexto: 'Venció ayer' });
    expect(crono.todos.find((i) => i.refId === 'incompleta')?.detalle).toContain('3 de 4 con precio');
  });

  it('the key dates are not due: the ones that passed are ready and the cierre is the heavy one', () => {
    const crono = armarCronograma(
      base({ fechas: { ...EMPTY_STATE.fechas, visita: mas(-2), consultas: mas(2), cierre: mas(20) } }),
      HOY,
    );
    const hito = (id: string) => crono.todos.find((i) => i.refId === id)!;
    expect(hito('visita')).toMatchObject({ estado: 'listo', plazoTexto: 'Fue hace 2 días', forma: 'rombo' });
    expect(hito('consultas')).toMatchObject({ estado: 'por-vencer', plazoTexto: 'En 2 días' });
    expect(hito('cierre')).toMatchObject({ estado: 'en-curso', destacado: true });
    expect(hito('visita').destacado).toBe(false);
  });

  it('sets aside what has no date, and lists it in the table and not in the drawing', () => {
    const crono = armarCronograma(base({ equipo: [persona('p1', 'Ana', 'Estudios')], tareas: [tarea('a', { responsableId: 'p1', fecha: null }), tarea('b', { responsableId: 'p1', fecha: mas(2) })] }), HOY);
    expect(crono.sinFecha.map((i) => i.refId)).toEqual(['a']);
    expect(crono.sinFecha[0].pos).toBeNull();
    expect(crono.todos.map((i) => i.refId)).toEqual(['b', 'a']);
    expect(crono.carriles[0].items.filter((i) => i.pos !== null)).toHaveLength(1);
  });

  it('pins an item older than the line to the left edge', () => {
    const crono = armarCronograma(base({ equipo: [persona('p1', 'Ana', 'Estudios')], tareas: [tarea('vieja', { responsableId: 'p1', fecha: mas(-60) })] }), HOY);
    expect(crono.todos[0].pos).toMatchObject({ col: 0, recortado: true });
    expect(crono.todos[0].estado).toBe('vencido');
  });
});

describe('armarCronograma: placement', () => {
  it('puts the items that overlap on different sub-rows and sizes the lane for them', () => {
    const crono = armarCronograma(
      base({
        equipo: [persona('p1', 'Ana', 'Estudios')],
        tareas: [
          tarea('a', { responsableId: 'p1', fecha: mas(8) }),
          tarea('b', { responsableId: 'p1', fecha: mas(8) }),
          tarea('c', { responsableId: 'p1', fecha: mas(8) }),
          tarea('lejos', { responsableId: 'p1', fecha: mas(14), estado: 'entregada', entregado: 'x' }),
        ],
      }),
      HOY,
    );
    const carril = crono.carriles[0];
    const filas = carril.items.filter((i) => i.refId !== 'lejos').map((i) => i.pos?.fila);
    expect([...filas].sort()).toEqual([0, 1, 2]);
    expect(carril.filas).toBe(3);
    // The one that does not overlap goes back to the first sub-row.
    expect(carril.items.find((i) => i.refId === 'lejos')?.pos?.fila).toBe(0);
  });

  it('keeps two items of the same lane on one sub-row when they are far enough apart', () => {
    const crono = armarCronograma(
      base({ entregables: [entregable('a', { vencimiento: mas(1) }), entregable('b', { vencimiento: mas(14) })], fechas: { ...EMPTY_STATE.fechas, cierre: mas(16) } }),
      HOY,
    );
    expect(crono.carriles[0].filas).toBe(1);
  });

  it('writes the title on the left of a mark that would not fit before the right edge', () => {
    const crono = armarCronograma(base({ fechas: { ...EMPTY_STATE.fechas, cierre: mas(10) } }), HOY);
    const cierre = crono.todos[0];
    expect(cierre.pos?.col).toBe(10);
    expect(cierre.pos?.etiqueta).toBe('izq');
    expect(crono.cierreCol).toBe(10);
  });

  it('marks today and the weeks of the axis', () => {
    const crono = armarCronograma(base({ fechas: { ...EMPTY_STATE.fechas, cierre: mas(20) } }), HOY);
    expect(crono.hoyCol).toBe(0);
    expect(crono.ticks).toHaveLength(crono.dias);
    // The 21st of December of 2026 is a Monday.
    expect(crono.semanas.find((week) => crono.ticks[week.col].day === '2026-12-21')?.label).toBe('21 dic');
    expect(crono.ticks.find((tick) => tick.day === '2026-12-19')?.finDeSemana).toBe(true);
  });
});

describe('the sample tender', () => {
  it('shows tasks of six people, the key dates and the summary', () => {
    const state = ejemplo();
    const crono = armarCronograma({ ...state, entregables: [], solicitudes: [] }, HOY);
    expect(crono.carriles[0].id).toBe('hitos');
    expect(crono.carriles.filter((carril) => carril.id.startsWith('persona:'))).toHaveLength(6);
    expect(crono.todos.filter((i) => i.fuente === 'tarea')).toHaveLength(10);
    expect(crono.cierre).toBe(mas(15));
    expect(resumenTexto(crono)).toMatch(/^Cronograma del 11 dic al /);
    expect(resumenTexto(crono)).toContain('El cierre de la licitación es el 2 ene.');
  });
});

describe('recortarTitulo', () => {
  it('shortens a long title and leaves a short one alone', () => {
    expect(recortarTitulo('Boleta')).toBe('Boleta');
    expect(recortarTitulo('Certificados de experiencia de obras similares', 20)).toHaveLength(20);
  });
});

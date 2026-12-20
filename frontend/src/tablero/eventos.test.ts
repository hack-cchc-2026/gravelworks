// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { eventosDe, eventosDelMes, eventosPorDia, primeroDelMes, semanasDelMes, sumarMeses, tituloDelDia, tituloDelMes } from './eventos';
import { ANA, entregable, gestionDePrueba, HOY, sampleRequest, snapshotDePrueba } from './testData';
import type { Filtro } from './types';

const SIN: Pick<Filtro, 'mias' | 'projectId' | 'persona'> = { mias: false, projectId: '', persona: '' };

const completo = () =>
  snapshotDePrueba('p1', 'Edificio Norte', {
    entregables: { items: [entregable('e1', { nombre: 'Boleta de seriedad', vencimiento: '2026-12-26', responsableId: 'p-ana' }), entregable('e2', { nombre: 'Sin fecha', vencimiento: null })] },
    cotizaciones: { requests: [sampleRequest({ name: 'Cerámica' })] },
  });

describe('eventosDe', () => {
  it('joins the four sources: tasks, key dates, deliverables and quotes', () => {
    const events = eventosDe([completo()], SIN, null);
    const kinds = new Set(events.map((event) => event.kind));
    expect([...kinds].sort()).toEqual(['cierre', 'cotizacion', 'entregable', 'hito', 'tarea']);
    expect(events.filter((event) => event.kind === 'tarea')).toHaveLength(6);
    expect(events.filter((event) => event.kind === 'entregable').map((event) => event.title)).toEqual(['Boleta de seriedad']);
  });

  it('the cierre is its own kind and appears once, even with a quote that closes the same day', () => {
    const events = eventosDe([completo()], SIN, null);
    expect(events.filter((event) => event.kind === 'cierre')).toEqual([expect.objectContaining({ day: '2026-12-28', title: 'Cierre de la licitación' })]);
    expect(events.filter((event) => event.day === '2027-01-17')).toEqual([]);
  });

  it('the key dates include the boleta: issue and expiry', () => {
    const titles = eventosDe([completo()], SIN, null).filter((event) => event.kind === 'hito').map((event) => [event.title, event.day]);
    expect(titles).toEqual(
      expect.arrayContaining([
        ['Consultas al mandante', '2026-12-10'],
        ['Visita a terreno', '2026-12-17'],
        ['Emisión de la boleta de garantía', '2026-12-20'],
        ['Vence la boleta de garantía', '2027-01-19'],
      ]),
    );
  });

  it('keeps a key date that is before today: the calendar also looks back', () => {
    const events = eventosDe([completo()], SIN, null);
    const consultas = events.find((event) => event.title === 'Consultas al mandante');
    expect(consultas?.day).toBe('2026-12-10');
    expect(consultas!.day < HOY).toBe(true);
  });

  it('the quotes bring the confirmation and the prices deadline of each request', () => {
    const cot = eventosDe([completo()], SIN, null).filter((event) => event.kind === 'cotizacion');
    expect(cot.map((event) => [event.day, event.title])).toEqual([
      ['2026-12-21', 'Confirmar: Cerámica'],
      ['2026-12-23', 'Precios: Cerámica'],
    ]);
  });

  it('a deliverable that is ready or delivered is done; a task delivered too', () => {
    const snapshot = snapshotDePrueba('p1', 'X', { entregables: { items: [entregable('e1', { vencimiento: '2026-12-26', estado: 'listo' })] } });
    const events = eventosDe([snapshot], SIN, null);
    expect(events.find((event) => event.kind === 'entregable')?.done).toBe(true);
    expect(events.find((event) => event.id.endsWith('t-entregada'))?.done).toBe(true);
    expect(events.find((event) => event.id.endsWith('t-hoy'))?.done).toBe(false);
  });

  it('a task without a date is not an event', () => {
    expect(eventosDe([snapshotDePrueba()], SIN, null).some((event) => event.id.endsWith('t-sin'))).toBe(false);
  });

  it('«Mías» filters tasks and deliverables by person, but the key dates and the quotes stay', () => {
    const events = eventosDe([completo()], { ...SIN, mias: true }, ANA.nombre);
    expect(events.filter((event) => event.kind === 'tarea').every((event) => event.lines[0] === 'Responsable: Ana Rojas')).toBe(true);
    expect(events.some((event) => event.kind === 'cierre')).toBe(true);
    expect(events.some((event) => event.kind === 'cotizacion')).toBe(true);
    expect(events.some((event) => event.kind === 'entregable')).toBe(true);
    expect(eventosDe([completo()], { ...SIN, mias: true }, 'Luis Soto').some((event) => event.kind === 'entregable')).toBe(false);
  });

  it('filters by project, and links to where the date lives', () => {
    const events = eventosDe([completo(), snapshotDePrueba('p2', 'Otro')], { ...SIN, projectId: 'p2' }, null);
    expect(new Set(events.map((event) => event.projectId))).toEqual(new Set(['p2']));
    const tarea = eventosDe([snapshotDePrueba('p2', 'Otro')], SIN, null).find((event) => event.id.endsWith('t-hoy'));
    expect(tarea?.to).toBe('/projects/p2/gestion?tarea=t-hoy');
  });

  it('is sorted by day and, inside a day, the cierre comes first', () => {
    const snapshot = snapshotDePrueba('p1', 'X', { gestion: gestionDePrueba({ fechas: { ...gestionDePrueba().fechas, cierre: '2026-12-18' } }) });
    const events = eventosDe([snapshot], SIN, null);
    expect(events.map((event) => event.day)).toEqual([...events.map((event) => event.day)].sort());
    expect(events.filter((event) => event.day === '2026-12-18').map((event) => event.kind)).toEqual(['cierre', 'tarea']);
  });
});

describe('the month', () => {
  it('December 2026 runs from Monday 30 November to Sunday 3 January, in weeks of seven days from Monday', () => {
    const semanas = semanasDelMes('2026-12-19');
    expect(semanas).toHaveLength(5);
    expect(semanas[0][0]).toBe('2026-11-30');
    expect(semanas[4][6]).toBe('2027-01-03');
    expect(semanas.every((semana) => semana.length === 7)).toBe(true);
  });

  it('a month that fits four weeks has four (February 2027 starts on a Monday)', () => {
    expect(semanasDelMes('2027-02-10')).toHaveLength(4);
  });

  it('a month can need six weeks', () => {
    expect(semanasDelMes('2026-08-01')).toHaveLength(6);
  });

  it('moves between months, also over the year', () => {
    expect(sumarMeses('2026-12-19', 1)).toBe('2027-01-01');
    expect(sumarMeses('2026-01-31', -1)).toBe('2025-12-01');
    expect(primeroDelMes('2026-12-19')).toBe('2026-12-01');
  });

  it('keeps the events of the weeks shown, and groups them by day', () => {
    const events = eventosDe([completo()], SIN, null);
    const delMes = eventosDelMes(events, '2026-12-19');
    expect(delMes.every((event) => event.day >= '2026-11-30' && event.day <= '2027-01-03')).toBe(true);
    expect(delMes.some((event) => event.day === '2027-01-19')).toBe(false);
    expect(eventosDelMes(events, '2027-01-19').some((event) => event.title === 'Vence la boleta de garantía')).toBe(true);
    expect(eventosPorDia(delMes).get('2026-12-28')?.[0].kind).toBe('cierre');
  });

  it('writes the titles in Spanish', () => {
    expect(tituloDelMes('2026-12-19')).toBe('Diciembre de 2026');
    expect(tituloDelDia('2026-12-19')).toBe('Sábado 19 de diciembre');
  });
});

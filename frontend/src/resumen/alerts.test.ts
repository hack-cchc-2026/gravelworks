import { describe, expect, it } from 'vitest';
import { buildAlerts, alertTotal, POR_VENCER_DIAS } from './alerts';
import type { CotizacionesData } from './sources/cotizaciones';
import type { GestionData, GestionTarea } from './sources/gestion';
import { nextDate, upcomingItems } from './upcoming';
import { sheetsWithNewRevision, sheetLabel } from './revisions';
import type { Page } from '../api/types';

const TODAY = '2026-12-19';

const tarea = (id: string, fecha: string | null, estado = 'pendiente', extra: Partial<GestionTarea> = {}): GestionTarea => ({
  id,
  titulo: `Tarea ${id}`,
  area: '',
  responsableId: null,
  fecha,
  estado,
  entregado: '',
  ...extra,
});

const gestion = (tareas: GestionTarea[], fechas: Partial<GestionData['fechas']> = {}): GestionData => ({
  fechas: { cierre: null, consultas: null, respuestas: null, visita: null, boletaVence: null, ...fechas },
  equipo: [{ id: 'p1', nombre: 'Ana Rojas', area: 'Estudios' }],
  tareas,
  boletas: [],
});

const base = { projectId: 'p-1', gestion: null, cotizaciones: null, sinPrecio: null, revisionNueva: null };

describe('buildAlerts, revisión', () => {
  it('adds one alert with what the review found, serious when an inconsistency is serious, leading to the Revisión tab', () => {
    const [warning] = buildAlerts({ ...base, revision: { inconsistencias: 1, altas: 0, supuestos: 2 } }, TODAY);
    expect(warning).toMatchObject({ kind: 'revision', tone: 'warning', count: 3, text: 'Revisión: 1 inconsistencia y 2 supuestos abiertos', to: '/projects/p-1/revision' });
    const [danger] = buildAlerts({ ...base, revision: { inconsistencias: 2, altas: 1, supuestos: 0 } }, TODAY);
    expect(danger).toMatchObject({ tone: 'danger', text: 'Revisión: 2 inconsistencias' });
  });

  it('says nothing without a review or with nothing found', () => {
    expect(buildAlerts({ ...base, revision: null }, TODAY)).toEqual([]);
    expect(buildAlerts({ ...base, revision: { inconsistencias: 0, altas: 0, supuestos: 0 } }, TODAY)).toEqual([]);
  });
});

describe('buildAlerts, entregables', () => {
  const item = <E extends 'pendiente' | 'listo'>(vencimiento: string | null, estado: E) => ({ vencimiento, estado, sobre: 'tecnico' as const, responsableId: null });
  const entregables = { items: [item('2026-12-10', 'pendiente'), item('2026-12-10', 'listo'), item(null, 'pendiente')] };

  it('warns about the overdue ones and links to their tab', () => {
    const [alert] = buildAlerts({ ...base, entregables }, TODAY);
    expect(alert).toMatchObject({ kind: 'entregables-vencidos', tone: 'danger', count: 1, text: '1 entregable vencido', to: '/projects/p-1/entregables' });
  });

  it('says nothing without deliverables or when none is late', () => {
    expect(buildAlerts({ ...base, entregables: null }, TODAY)).toEqual([]);
    expect(buildAlerts({ ...base, entregables: { items: [item('2026-12-30', 'pendiente')] } }, TODAY)).toEqual([]);
  });
});

describe('buildAlerts, conditions of the quotes', () => {
  it('adds one line with the count, red when any is serious, and leads to Cotizaciones', () => {
    const [warning] = buildAlerts({ ...base, condiciones: { count: 3, danger: false } }, TODAY);
    expect(warning).toMatchObject({ kind: 'condiciones', tone: 'warning', count: 3, text: '3 alertas en las condiciones de cotizaciones', to: '/projects/p-1/cotizaciones' });
    expect(buildAlerts({ ...base, condiciones: { count: 1, danger: true } }, TODAY)[0]).toMatchObject({ tone: 'danger', text: '1 alerta en las condiciones de cotizaciones' });
  });

  it('has no line without alerts or without the data', () => {
    expect(buildAlerts({ ...base, condiciones: null }, TODAY)).toEqual([]);
    expect(buildAlerts({ ...base, condiciones: { count: 0, danger: false } }, TODAY)).toEqual([]);
    expect(buildAlerts(base, TODAY)).toEqual([]);
  });
});

describe('buildAlerts', () => {
  it('has none with nothing to say', () => {
    expect(buildAlerts(base, TODAY)).toEqual([]);
  });

  it('separates late tasks from the ones that expire in 3 days or fewer, and ignores delivered ones', () => {
    const alerts = buildAlerts(
      {
        ...base,
        gestion: gestion([
          tarea('a', '2026-12-18'),
          tarea('b', '2026-12-19'),
          tarea('c', '2026-12-22'),
          tarea('d', '2026-12-23'),
          tarea('e', '2026-12-01', 'entregada'),
          tarea('f', null),
        ]),
      },
      TODAY,
    );
    expect(alerts.map((alert) => [alert.kind, alert.count])).toEqual([
      ['vencidas', 1],
      ['por-vencer', 2],
    ]);
    expect(POR_VENCER_DIAS).toBe(3);
    expect(alerts[0].tone).toBe('danger');
  });

  it('counts «acusó recibo» as open: it is not delivered', () => {
    const alerts = buildAlerts({ ...base, gestion: gestion([tarea('a', '2026-12-10', 'acuso')]) }, TODAY);
    expect(alerts.map((alert) => alert.kind)).toEqual(['vencidas']);
  });

  it('adds the partidas without price, the invitees without answer and the sheets with a new revision, each to its tab', () => {
    const cotizaciones: CotizacionesData = {
      requests: [
        {
          itemIds: ['i'],
          invitees: [
            { status: 'sin-respuesta', confirmBy: '2026-12-30', pricedItemIds: [] },
            { status: 'invitado', confirmBy: '2026-12-10', pricedItemIds: [] },
            { status: 'invitado', confirmBy: '2026-12-30', pricedItemIds: [] },
            { status: 'cotizo', confirmBy: '2026-12-10', pricedItemIds: ['i'] },
          ],
        },
      ],
    };
    const alerts = buildAlerts({ ...base, cotizaciones, sinPrecio: 3, revisionNueva: 2 }, TODAY);
    expect(alerts.map((alert) => [alert.kind, alert.count, alert.to])).toEqual([
      ['sin-precio', 3, '/projects/p-1/itemizado'],
      ['sin-respuesta', 2, '/projects/p-1/cotizaciones'],
      ['revision-nueva', 2, '/projects/p-1/versiones'],
    ]);
    expect(alertTotal(alerts)).toBe(7);
  });

  it('leaves out a group with nothing in it', () => {
    expect(buildAlerts({ ...base, sinPrecio: 0, revisionNueva: 0, gestion: gestion([]) }, TODAY)).toEqual([]);
  });

  it('leads the tasks to Gestión', () => {
    const [alert] = buildAlerts({ ...base, gestion: gestion([tarea('a', '2026-12-01')]) }, TODAY);
    expect(alert.to).toBe('/projects/p-1/gestion');
  });
});

describe('upcomingItems', () => {
  it('takes the 5 nearest, the late tasks first, with who and the state, and always the close and the boleta', () => {
    const data = gestion(
      [
        tarea('a', '2026-12-30', 'en-curso', { responsableId: 'p1' }),
        tarea('b', '2026-12-18'),
        tarea('c', '2026-12-21', 'en-curso', { responsableId: 'p1' }),
        tarea('d', '2027-01-10'),
        tarea('e', '2026-12-25'),
        tarea('x', '2026-12-20', 'entregada'),
        tarea('y', null),
      ],
      { cierre: '2026-12-28', boletaVence: '2027-02-01' },
    );
    const items = upcomingItems(data, 'p-1', TODAY);
    expect(items.map((item) => item.id)).toEqual(['tarea:b', 'tarea:c', 'tarea:e', 'hito:cierre', 'hito:boletaVence']);
    expect(items[0]).toMatchObject({ overdue: true, estado: 'Pendiente' });
    expect(items[1]).toMatchObject({ who: 'Ana Rojas', estado: 'En curso' });
    // Ana's task (30 dic) is farther than the three nearest, so the close and the boleta took its place.
    expect(items.some((item) => item.id === 'tarea:a')).toBe(false);
  });

  it('includes the close and the expiry of the boleta when they are saved, and not when they passed', () => {
    const items = upcomingItems(gestion([], { cierre: '2026-12-28', boletaVence: '2026-12-30', visita: '2026-12-01' }), 'p-1', TODAY);
    expect(items.map((item) => item.label)).toEqual(['Cierre de la licitación', 'Vence la boleta de garantía']);
  });

  it('is empty without Gestión', () => {
    expect(upcomingItems(null, 'p-1', TODAY)).toEqual([]);
  });
});

describe('nextDate', () => {
  it('is the nearest of the close and the boleta that has not passed', () => {
    expect(nextDate(gestion([], { cierre: '2026-12-28', boletaVence: '2026-12-24' }), TODAY)).toEqual({ label: 'Boleta', day: '2026-12-24' });
    expect(nextDate(gestion([], { cierre: '2026-12-10', boletaVence: '2026-12-24' }), TODAY)).toEqual({ label: 'Boleta', day: '2026-12-24' });
    expect(nextDate(gestion([], { cierre: '2026-12-10' }), TODAY)).toBeNull();
    expect(nextDate(null, TODAY)).toBeNull();
  });
});

const page = (id: string, name: string): Page => ({
  id,
  project_id: 'p-1',
  page_number: 1,
  name,
  status: 'ready',
  width_px: 1,
  height_px: 1,
  dpi: 1,
  scale: null,
  image_url: '',
});

describe('sheetsWithNewRevision', () => {
  const pages = [page('a', 'A-101 Planta (rev. A)'), page('b', 'A-101 Planta (rev. B)'), page('c', 'A-102 Cortes'), page('d', 'A-103 Fachada (rev. A)')];

  it('finds the older sheets of a code that has a newer revision', () => {
    expect(sheetsWithNewRevision(pages, []).map((item) => item.id)).toEqual(['a']);
  });

  it('does not count a sheet that was already marked as replaced', () => {
    expect(sheetsWithNewRevision(pages, ['a'])).toEqual([]);
  });

  it('does not take two sheets with the same code and no revision for revisions of each other', () => {
    expect(sheetsWithNewRevision([page('a', 'A-101 Planta'), page('b', 'A-101 Cortes')], [])).toEqual([]);
  });

  it('writes the code and the revision of a sheet', () => {
    expect(sheetLabel(pages[1])).toEqual({ code: 'A-101', revision: 'B' });
    expect(sheetLabel(pages[2])).toEqual({ code: 'A-102', revision: null });
  });
});

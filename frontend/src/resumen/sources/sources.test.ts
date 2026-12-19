import { afterEach, describe, expect, it } from 'vitest';
import { aclaracionesSource } from './aclaraciones';
import { cotizacionesSource, inviteesSinRespuesta, itemsPriced } from './cotizaciones';
import { gestionSource, parseGestion, setGestionBridge } from './gestion';
import { presupuestoSource } from './presupuesto';

afterEach(() => {
  localStorage.clear();
  setGestionBridge(null);
});

const save = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

describe('sources of modules that are not in dev', () => {
  it('give null when the module saved nothing: its blocks do not show', () => {
    setGestionBridge({ read: () => null, writer: null });
    for (const source of [gestionSource, cotizacionesSource, aclaracionesSource, presupuestoSource]) {
      expect(source.read('p-1')).toBeNull();
    }
  });

  it('give null for a copy that is damaged or has another shape', () => {
    setGestionBridge({ read: () => null, writer: null });
    localStorage.setItem('gw:gestion:p-1', '{no es json');
    save('gw:cotizaciones:p-1', { requests: 'x' });
    save('gw:aclaraciones:p-1', [1]);
    save('gw:apu:p-1', { apus: [] });
    for (const source of [gestionSource, cotizacionesSource, aclaracionesSource, presupuestoSource]) {
      expect(source.read('p-1')).toBeNull();
    }
  });

  it('read Gestión as it is saved: dates, the end of the boleta, the team and the tasks', () => {
    setGestionBridge({ read: () => null, writer: null });
    save('gw:gestion:p-1', {
      fechas: { cierre: '2026-12-28', consultas: null, respuestas: null, visita: 'no es fecha', boleta: { emision: '2026-12-01', duracion: 30, monto: 5 } },
      equipo: [{ id: 'e1', nombre: ' Ana Rojas ', area: 'Estudios', contacto: '', responsableEstudio: true }, 7],
      tareas: [{ id: 't1', titulo: 'Balance', responsableId: 'e1', fecha: '2026-12-20', estado: 'acuso', entregado: '', area: 'Legal' }, { sinId: true }],
    });
    const data = gestionSource.read('p-1');
    expect(data?.fechas).toEqual({ cierre: '2026-12-28', consultas: null, respuestas: null, visita: null, boletaVence: '2026-12-31' });
    expect(data?.equipo).toEqual([{ id: 'e1', nombre: 'Ana Rojas', area: 'Estudios' }]);
    expect(data?.tareas).toHaveLength(1);
    expect(data?.tareas[0]).toMatchObject({ id: 't1', estado: 'acuso', responsableId: 'e1' });
  });

  it('read Gestión through its own module when it is there', () => {
    setGestionBridge({ read: () => ({ fechas: { cierre: '2027-01-05' }, equipo: [], tareas: [] }), writer: null });
    expect(gestionSource.read('p-9')?.fechas.cierre).toBe('2027-01-05');
  });

  it('count the items with a price and the invitees without answer in Cotizaciones', () => {
    save('gw:cotizaciones:p-1', {
      requests: [
        {
          id: 'r1',
          closingDate: '2026-12-30',
          confirmBy: '2026-12-10',
          items: [{ id: 'i1' }, { id: 'i2' }],
          invitees: [
            { id: 'v1', status: 'cotizo', prices: { i1: 100, i2: 0 } },
            { id: 'v2', status: 'invitado', prices: {} },
          ],
        },
      ],
    });
    const data = cotizacionesSource.read('p-1');
    expect(data && itemsPriced(data)).toEqual({ items: 2, priced: 1 });
    expect(data && inviteesSinRespuesta(data, '2026-12-19')).toBe(1);
  });

  it('count the aclaraciones that are still open or not applied yet', () => {
    save('gw:aclaraciones:p-1', {
      items: [
        { id: 'a', stillOpen: true, links: [] },
        { id: 'b', stillOpen: false, links: [{ applied: { at: 'x' } }] },
        { id: 'c', stillOpen: false, links: [{ applied: null }] },
      ],
    });
    expect(aclaracionesSource.read('p-1')).toEqual({ total: 3, open: 2 });
  });

  it('count the partidas that have an APU', () => {
    save('gw:apu:p-1', { apus: { a: { lines: [{ id: 'l' }] }, b: { lines: [] } } });
    expect(presupuestoSource.read('p-1')).toEqual({ apuRows: 1 });
  });
});

describe('parseGestion', () => {
  it('needs the dates, the team or the tasks to be Gestión', () => {
    expect(parseGestion({ foo: 1 })).toBeNull();
    expect(parseGestion(null)).toBeNull();
    expect(parseGestion({ tareas: [] })).not.toBeNull();
  });
});

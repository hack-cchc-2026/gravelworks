// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { crearDesdePlantilla, PLANTILLA, proponer } from './plantilla';
import { HOY, persona, tarea } from './testData';
import { EMPTY_STATE } from './types';

const cierre = '2027-01-02';

describe('plantilla', () => {
  it('counts every date backwards from the cierre', () => {
    const byKey = Object.fromEntries(proponer(cierre, []).map((item) => [item.clave, item.fecha]));
    expect(byKey).toEqual({
      'boleta-pedir': '2026-12-23', // 10 days before
      'boleta-tener': '2026-12-30', // 3 days before
      balance: '2026-12-26', // 7
      curriculums: '2026-12-26', // 7
      experiencia: '2026-12-26', // 7
      programa: '2026-12-28', // 5
      itemizado: '2026-12-30', // 3
      flujo: '2026-12-30', // 3
      declaraciones: '2026-12-28', // 5
      revision: '2027-01-01', // 1
    });
  });

  it('has the typical tasks the study of a tender needs, each with its envelope and area', () => {
    expect(PLANTILLA.map((item) => item.titulo)).toEqual([
      'Pedir la boleta de garantía al banco',
      'Tener la boleta de garantía',
      'Balance y estado de resultados',
      'Currículums y certificados del equipo',
      'Certificados de experiencia de obras similares',
      'Programa de obra',
      'Itemizado valorizado y presupuesto',
      'Flujo de caja',
      'Declaraciones juradas',
      'Revisión final y armado de sobres',
    ]);
    for (const item of PLANTILLA) {
      expect(item.area).not.toBe('');
      expect(item.diasAntes).toBeGreaterThan(0);
    }
  });

  it('marks what was already created, so it is not proposed twice', () => {
    const propuestas = proponer(cierre, [tarea('a', { clave: 'balance' })]);
    expect(propuestas.find((item) => item.clave === 'balance')?.yaCreada).toBe(true);
    expect(propuestas.filter((item) => item.yaCreada)).toHaveLength(1);
  });

  it('creates only the chosen tasks, as proposals, pending today, with the first person of the area', () => {
    const state = { ...EMPTY_STATE, equipo: [persona('p1', 'Responsable de contabilidad', 'Contabilidad y finanzas'), persona('p2', 'Otra', 'Contabilidad y finanzas')] };
    const next = crearDesdePlantilla(state, [{ clave: 'balance', fecha: '2026-12-26' }, { clave: 'programa', fecha: '2026-12-29' }], HOY);

    expect(next.tareas).toHaveLength(2);
    const [balance, programa] = next.tareas;
    expect(balance).toMatchObject({ titulo: 'Balance y estado de resultados', sobre: 'Administrativo', responsableId: 'p1', fecha: '2026-12-26', estado: 'pendiente', propuesta: true, clave: 'balance', estadoDesde: HOY });
    // The date the person edited is the one that is kept.
    expect(programa).toMatchObject({ fecha: '2026-12-29', responsableId: null, propuesta: true });
  });

  it('does not repeat a task that already exists', () => {
    const state = { ...EMPTY_STATE, tareas: [tarea('a', { clave: 'balance' })] };
    const next = crearDesdePlantilla(state, [{ clave: 'balance', fecha: '2026-12-26' }, { clave: 'balance', fecha: '2026-12-27' }], HOY);
    expect(next).toBe(state);
  });
});

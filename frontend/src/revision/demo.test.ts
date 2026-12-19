import { beforeEach, describe, expect, it } from 'vitest';
import { createMockClient, MOCK_SEED } from '../api/mock';
import type { TakeoffResponse } from '../api/types';
import { exampleState } from '../cotizaciones/example';
import { ejemploGestion } from '../gestion/ejemplo';
import { buildRows } from '../itemizado/rows';
import { seedAclaracionesEjemplo } from '../pendientes/aclaraciones/ejemplo';
import { readApus } from '../presupuesto/stores';
import { DEFAULT_PERCENTAGES } from '../presupuesto/summary';
import { todayDay } from '../resumen/days';
import { buildRevision } from './engine';
import type { RevisionInput } from './input';
import { RANGOS_POR_OMISION } from './types';

/** The sample building of the simulated app, read the way the screen reads it, through the engine. */
export async function demoInput(): Promise<RevisionInput> {
  window.localStorage.clear();
  seedAclaracionesEjemplo(window.localStorage);
  const projectId = MOCK_SEED.buildingProjectId;
  const api = createMockClient({ seed: true });
  const [conditions, totals, pages] = await Promise.all([api.listConditions(projectId), api.listQuantities(projectId), api.listPages(projectId)]);
  const ready = pages.filter((page) => page.status === 'ready');
  const takeoffs = new Map<string, TakeoffResponse>();
  for (const page of ready) takeoffs.set(page.id, await api.getTakeoff(page.id));
  const stored = JSON.parse(window.localStorage.getItem(`gw:prices:${projectId}`) ?? '{}') as { prices: Record<string, number> };
  const aclaraciones = JSON.parse(window.localStorage.getItem(`gw:aclaraciones:${projectId}`) ?? '{"items":[]}') as RevisionInput['aclaraciones'];
  const today = todayDay();
  return {
    projectId,
    today,
    rows: buildRows({ conditions, totals, pages: ready, takeoffs }),
    conditions,
    prices: stored.prices,
    currency: 'CLP',
    apus: readApus(null),
    pages: ready,
    superseded: [],
    takeoffs,
    materiales: { items: [], losses: {}, elements: {} },
    cotizaciones: exampleState(today),
    gestion: ejemploGestion(today),
    presupuesto: { settings: { ...DEFAULT_PERCENTAGES, areaKey: null }, saved: false },
    aclaraciones,
    licitacion: null,
    rangos: RANGOS_POR_OMISION,
  };
}

describe('the review of the sample building (Las Araucarias)', () => {
  beforeEach(() => window.localStorage.clear());

  it('finds at least five inconsistencies that come from the sample data', async () => {
    const { inconsistencias } = buildRevision(await demoInput());
    const ids = inconsistencias.map((item) => item.id);
    expect(inconsistencias.length).toBeGreaterThanOrEqual(5);
    expect(ids.some((id) => id.startsWith('inc:revision-doble:a-101'))).toBe(true);
    expect(ids.some((id) => id.startsWith('inc:conteo:'))).toBe(true);
    expect(ids.some((id) => id.startsWith('inc:espesor:'))).toBe(true);
    expect(ids.some((id) => id.startsWith('inc:aclaracion:'))).toBe(true);
    expect(ids.some((id) => id.startsWith('inc:sin-precio:'))).toBe(true);
    // The counts that change between rev. A and rev. B are the columns and the fixtures; the doors do not change.
    const conteos = inconsistencias.filter((item) => item.id.startsWith('inc:conteo:')).map((item) => item.titulo);
    expect(conteos.some((titulo) => titulo.includes('Pilar'))).toBe(true);
    expect(conteos.some((titulo) => titulo.includes('Artefactos'))).toBe(true);
    expect(conteos.some((titulo) => titulo.includes('Puertas'))).toBe(false);
  });

  it('finds about eight assumptions and writes a question for each', async () => {
    const { supuestos } = buildRevision(await demoInput());
    expect(supuestos.length).toBeGreaterThanOrEqual(8);
    for (const supuesto of supuestos) {
      expect(supuesto.pregunta.startsWith('¿')).toBe(true);
      expect(supuesto.pregunta.endsWith('?') || supuesto.pregunta.endsWith('.')).toBe(true);
      expect(supuesto.titulo).not.toMatch(/…|sin dato|pronto/i);
    }
    expect(supuestos.some((item) => item.id.startsWith('sup:cotizacion:'))).toBe(true);
    expect(supuestos.some((item) => item.id === 'sup:porcentaje:gg')).toBe(true);
  });
});

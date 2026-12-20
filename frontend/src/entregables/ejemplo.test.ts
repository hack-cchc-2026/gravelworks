import { describe, expect, it } from 'vitest';
import { EJEMPLO_PROJECT_ID, ejemploGestion } from '../gestion/ejemplo';
import { cifras } from './model';
import { AVISO_SIMULADO } from './plantilla';
import { defaultSeed, ejemploEntregables, sampleFor } from './ejemplo';
import { createLocalStorageEntregablesStore } from './store';
import { SOBRES_ENTREGABLE } from './types';
import { HOY } from './testData';

describe('ejemploEntregables', () => {
  const { items } = ejemploEntregables(HOY);

  it('has 13 items spread over the three envelopes, each one marked as the simulated reading', () => {
    expect(items).toHaveLength(13);
    for (const sobre of SOBRES_ENTREGABLE) expect(items.filter((item) => item.sobre === sobre).length).toBeGreaterThan(0);
    expect(items.every((item) => item.origen === 'simulada')).toBe(true);
    expect(AVISO_SIMULADO).toBe('Lista típica de licitación de obra: revisa cada fuente con tus bases');
    expect(new Set(items.map((item) => item.id)).size).toBe(13);
  });

  it('is in the charge of people of the sample team of Gestión', () => {
    const team = new Set(ejemploGestion(HOY).equipo.map((persona) => persona.id));
    expect(items.every((item) => item.responsableId !== null && team.has(item.responsableId))).toBe(true);
  });

  it('has some ready or delivered and some overdue', () => {
    const figures = cifras(items, HOY);
    expect(figures.listos).toBeGreaterThanOrEqual(2);
    expect(figures.vencidos).toBeGreaterThanOrEqual(1);
    expect(figures.listos + figures.vencidos).toBeLessThan(13);
  });
});

describe('the seed', () => {
  it('only exists in the simulated app, for its building project', () => {
    expect(sampleFor(EJEMPLO_PROJECT_ID, true, HOY)?.items).toHaveLength(13);
    expect(sampleFor(EJEMPLO_PROJECT_ID, false, HOY)).toBeNull();
    expect(sampleFor('another-project', true, HOY)).toBeNull();
    expect(defaultSeed('another-project')).toBeNull();
  });

  it('fills a project with nothing saved, and gives way to whatever was saved', () => {
    localStorage.clear();
    const store = createLocalStorageEntregablesStore(localStorage, (projectId) => sampleFor(projectId, true, HOY));
    expect(store.get(EJEMPLO_PROJECT_ID).items).toHaveLength(13);
    store.set(EJEMPLO_PROJECT_ID, { items: [] });
    expect(createLocalStorageEntregablesStore(localStorage, (projectId) => sampleFor(projectId, true, HOY)).get(EJEMPLO_PROJECT_ID).items).toHaveLength(0);
    localStorage.clear();
  });
});

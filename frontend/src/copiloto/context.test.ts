import { describe, expect, it } from 'vitest';
import { chipLabel, contextOf, copilotoRouteOf } from './context';

describe('copiloto context', () => {
  it('recognizes the views where the copiloto answers', () => {
    expect(copilotoRouteOf('/projects/p1/cubicacion/r1')).toEqual({ view: 'cubicacion', revisionId: 'r1' });
    expect(copilotoRouteOf('/projects/p1/cubicacion')).toEqual({ view: 'cubicacion' });
    expect(copilotoRouteOf('/projects/p1/cubicacion/nueva')).toEqual({ view: 'cubicacion' });
    expect(copilotoRouteOf('/projects/p1/propuesta')).toEqual({ view: 'propuesta' });
    expect(copilotoRouteOf('/projects/p1/itemizado')).toEqual({ view: 'itemizado' });
    expect(copilotoRouteOf('/projects/p1/itemizado/licitacion')).toBeNull();
    expect(copilotoRouteOf('/projects/p1/materiales')).toBeNull();
    expect(copilotoRouteOf('/projects/p1/propuesta/otra')).toBeNull();
  });

  it('sends the revision with the cubicación and the study, and «otro» without a revision (contract: 422 otherwise)', () => {
    const revision = { view: 'cubicacion', revisionId: 'r1' } as const;
    expect(contextOf(revision, 'cubicacion')).toEqual({ view: 'cubicacion', revision_id: 'r1' });
    expect(contextOf(revision, 'estudio')).toEqual({ view: 'estudio', revision_id: 'r1' });
    expect(contextOf({ view: 'cubicacion' }, 'cubicacion')).toEqual({ view: 'otro' });
    expect(contextOf({ view: 'propuesta' }, 'estudio')).toEqual({ view: 'propuesta' });
    expect(contextOf({ view: 'itemizado' }, 'cubicacion')).toEqual({ view: 'estudio' });
    expect(contextOf(null, 'cubicacion')).toBeNull();
  });

  it('names the chip after the view', () => {
    expect(chipLabel({ view: 'cubicacion', revision_id: 'r1' }, 3)).toBe('Cubicación · Revisión 3');
    expect(chipLabel({ view: 'cubicacion', revision_id: 'r1' }, undefined)).toBe('Cubicación');
    expect(chipLabel({ view: 'estudio', revision_id: 'r1' }, 3)).toBe('Estudio');
    expect(chipLabel({ view: 'propuesta' }, undefined)).toBe('Propuesta');
  });
});

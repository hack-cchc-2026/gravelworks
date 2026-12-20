// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { EMPTY_VALUES, countByStage, fichaUrl, filterByStage, projectFromForm, stageOf, validate, valuesOf, type PublicProject } from './model';

const tender = (id: string, tenderStage: PublicProject['tenderStage'], extra: Partial<PublicProject> = {}): PublicProject => ({ id, name: id, tenderStage, ...extra });

describe('stage of a project', () => {
  it('is the manual one when there is one, otherwise the tender stage', () => {
    expect(stageOf({ tenderStage: 'adjudicado' })).toBe('adjudicado');
    expect(stageOf({ tenderStage: 'adjudicado', manualStage: 'construccion' })).toBe('construccion');
    expect(stageOf({})).toBe('licitacion');
  });
});

describe('counts and filters', () => {
  const list = [
    tender('a', 'licitacion'),
    tender('b', 'licitacion'),
    tender('c', 'adjudicado'),
    tender('d', 'adjudicado', { manualStage: 'construccion', progress: 40 }),
    tender('e', 'sin_adjudicar'),
    { id: 'f', name: 'f', manualStage: 'terminado' as const },
  ];

  it('counts by effective stage', () => {
    expect(countByStage(list)).toEqual({ licitacion: 2, adjudicado: 1, construccion: 1, terminado: 1, sin_adjudicar: 1 });
  });

  it('filters by stage and shows all with "todos"', () => {
    expect(filterByStage(list, 'licitacion').map((p) => p.id)).toEqual(['a', 'b']);
    expect(filterByStage(list, 'construccion').map((p) => p.id)).toEqual(['d']);
    expect(filterByStage(list, 'terminado').map((p) => p.id)).toEqual(['f']);
    expect(filterByStage(list, 'todos')).toHaveLength(6);
  });
});

describe('form', () => {
  const base = { id: 'x', tenderStage: 'adjudicado' as const, fetchedAt: '2026-12-19' };

  it('requires a name', () => {
    expect(validate({ ...EMPTY_VALUES, name: '  ' }).name).toBeTruthy();
    expect(validate({ ...EMPTY_VALUES, name: 'Sede' })).toEqual({});
  });

  it('accepts a progress of 0 to 100 only when the work has started or ended', () => {
    const values = { ...EMPTY_VALUES, name: 'Sede', stage: 'construccion' as const };
    expect(validate({ ...values, progress: '45' })).toEqual({});
    expect(validate({ ...values, progress: '101' }).progress).toBeTruthy();
    expect(validate({ ...values, progress: '-1' }).progress).toBeTruthy();
    expect(validate({ ...values, progress: '4,5' }).progress).toBeTruthy();
    // In a tender stage the field is not shown, so what it holds is not checked.
    expect(validate({ ...EMPTY_VALUES, name: 'Sede', stage: 'licitacion', progress: '900' })).toEqual({});
  });

  it('keeps the stage as manual only when it differs from the tender one', () => {
    const same = projectFromForm({ ...EMPTY_VALUES, name: 'Sede', stage: 'adjudicado' }, base, '2026-12-20');
    expect(same.manualStage).toBeUndefined();
    expect(same.updatedAt).toBeUndefined();

    const built = projectFromForm({ ...EMPTY_VALUES, name: 'Sede', stage: 'construccion', progress: '30' }, base, '2026-12-20');
    expect(built).toMatchObject({ manualStage: 'construccion', progress: 30, updatedAt: '2026-12-20', tenderStage: 'adjudicado' });
  });

  it('drops the progress of a stage that has none, and writes no empty field', () => {
    const project = projectFromForm({ ...EMPTY_VALUES, name: ' Sede ', stage: 'licitacion', progress: '30', organismo: ' ' }, { id: 'x' }, '2026-12-20');
    expect(project).toEqual({ id: 'x', name: 'Sede', manualStage: 'licitacion', updatedAt: '2026-12-20' });
    expect('progress' in project).toBe(false);
    expect('organismo' in project).toBe(false);
  });

  it('links the public page of the tender when there is a code', () => {
    const project = projectFromForm({ ...EMPTY_VALUES, name: 'Sede', code: ' 2405-109-lp26 ' }, { id: 'x' }, '2026-12-20');
    expect(project.code).toBe('2405-109-LP26');
    expect(project.url).toBe(fichaUrl('2405-109-LP26'));
  });

  it('reads amounts written with dots', () => {
    const project = projectFromForm({ ...EMPTY_VALUES, name: 'Sede', estimatedAmount: '150.000.000' }, { id: 'x' }, '2026-12-20');
    expect(project).toMatchObject({ estimatedAmount: 150000000, currency: 'CLP' });
    expect(validate({ ...EMPTY_VALUES, name: 'Sede', estimatedAmount: 'mucho' }).estimatedAmount).toBeTruthy();
  });

  it('round-trips a saved project through the form', () => {
    const saved = tender('p', 'adjudicado', { manualStage: 'construccion', progress: 55, updatedAt: '2026-12-10', code: '1-2-LP26', url: fichaUrl('1-2-LP26'), supplier: 'Zuva SPA' });
    expect(projectFromForm(valuesOf(saved), saved, '2026-12-20')).toEqual({ ...saved, name: 'p' });
  });
});

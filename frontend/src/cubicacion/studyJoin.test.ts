import { describe, expect, it } from 'vitest';
import type { CubicacionItem } from '../api/cubicacion';
import type { ItemOut, RevisionOut } from '../api/estudio';
import { compareRevisions } from './compare';
import { filterGroups, hasMissing, isVerified, joinStudy, NO_CHAPTER, NO_FILTERS, rowCount } from './studyJoin';
import { variableRationale } from './format';

const result = (id: string, status: CubicacionItem['status'], extra: Partial<CubicacionItem> = {}): CubicacionItem => ({
  id,
  source_item_id: id,
  description: `Partida ${id}`,
  unit: 'm2',
  quantity: status === 'pending' ? null : 10,
  status,
  evidence_ids: [],
  ...extra,
});

const review = (extra: Partial<RevisionOut> = {}): RevisionOut => ({
  version: 1,
  method: 'importacion',
  reason: 'Carga del itemizado',
  reviewer: null,
  created_at: '2026-12-19T00:00:00Z',
  status: 'pendiente',
  quantity: null,
  scope: null,
  criterion: null,
  formula: null,
  contributions: [],
  missing: [],
  assumptions: [],
  limitations: [],
  observations: [],
  approval: 'pendiente',
  inclusion: 'pendiente',
  inclusion_reason: null,
  ...extra,
});

const study = (code: string, position: number, chapter: string | null, extra: Partial<RevisionOut> = {}): ItemOut => ({
  id: `s-${code}`,
  code,
  position,
  description: `Partida ${code}`,
  unit: 'm2',
  chapter,
  origin: 'mandante',
  source: null,
  review: review(extra),
});

describe('joinStudy', () => {
  it('matches by code, orders by the study position and groups by chapter, «Sin capítulo» last', () => {
    const items = [result('2.1', 'measured'), result('1.1', 'estimated'), result('9.9', 'partial')];
    const groups = joinStudy(items, [study('1.1', 1, 'Obras provisionales'), study('3.1', 3, null), study('2.1', 2, 'Obra gruesa')]);
    expect(groups.map((group) => group.chapter)).toEqual(['Obras provisionales', 'Obra gruesa', NO_CHAPTER]);
    expect(groups[2].rows.map((row) => row.code)).toEqual(['3.1', '9.9']);
    // 3.1 is in the study but not in the revision; 9.9 is in the revision but not in the study.
    expect(groups[2].rows[0]).toMatchObject({ item: null, study: { code: '3.1' } });
    expect(groups[2].rows[1]).toMatchObject({ study: null, item: { id: '9.9' } });
  });

  it('without a study keeps the order of the revision under one group', () => {
    const groups = joinStudy([result('1.2', 'measured'), result('1.1', 'measured')], undefined);
    expect(groups).toHaveLength(1);
    expect(groups[0].rows.map((row) => row.code)).toEqual(['1.2', '1.1']);
  });

  it('never matches by description', () => {
    const groups = joinStudy([result('A', 'measured', { description: 'Partida B' })], [study('B', 1, 'X')]);
    expect(groups.flatMap((group) => group.rows).find((row) => row.code === 'B')?.item).toBeNull();
  });
});

describe('filters', () => {
  const groups = joinStudy(
    [
      result('1.1', 'measured'),
      result('1.2', 'estimated', { missing_information: ['Falta deslinde'] }),
      result('1.3', 'pending'),
      result('1.4', 'calculated'),
      result('9.9', 'partial'),
    ],
    [
      study('1.1', 1, 'Uno', { approval: 'aprobado', inclusion: 'excluido' }),
      study('1.2', 2, 'Uno', { approval: 'devuelto', inclusion: 'incluido' }),
      study('1.3', 3, 'Dos'),
      study('1.4', 4, 'Dos', { inclusion: 'incluido' }),
    ],
  );
  const codes = (filters: Partial<typeof NO_FILTERS>) =>
    filterGroups(groups, { ...NO_FILTERS, ...filters })
      .flatMap((group) => group.rows)
      .map((row) => row.code);

  it('by technical status', () => {
    expect(codes({ status: 'estimated' })).toEqual(['1.2']);
    expect(codes({ status: 'partial' })).toEqual(['9.9']);
  });

  it('by approval and by inclusion, separately', () => {
    expect(codes({ approval: 'aprobado' })).toEqual(['1.1']);
    expect(codes({ inclusion: 'incluido' })).toEqual(['1.2', '1.4']);
    expect(codes({ approval: 'pendiente', inclusion: 'incluido' })).toEqual(['1.4']);
    // A row outside the item list has no decision: it only shows with «any».
    expect(codes({ approval: 'pendiente' })).not.toContain('9.9');
  });

  it('by missing information (stated, or a pending quantity)', () => {
    expect(codes({ missingOnly: true })).toEqual(['1.2', '1.3']);
  });

  it('drops chapters left empty and counts the rows', () => {
    const shown = filterGroups(groups, { ...NO_FILTERS, status: 'measured' });
    expect(shown.map((group) => group.chapter)).toEqual(['Uno']);
    expect(rowCount(shown)).toBe(1);
    expect(rowCount(filterGroups(groups, NO_FILTERS))).toBe(5);
  });

  it('tells verified from tentative quantities', () => {
    expect(isVerified('measured')).toBe(true);
    expect(isVerified('calculated')).toBe(true);
    expect(isVerified('estimated')).toBe(false);
    expect(isVerified('partial')).toBe(false);
    expect(hasMissing(groups[0].rows[0])).toBe(false);
  });
});

describe('compareRevisions by formula and sources', () => {
  it('reports a changed formula and the sources the evidence cites', () => {
    const before = result('1.2', 'estimated', { formula: 'a*b', evidence_ids: ['e1'] });
    const after = result('1.2', 'estimated', { formula: 'a*c', evidence_ids: ['e2', 'e3'] });
    const diff = compareRevisions([before], [after], {
      parent: [{ id: 'e1', source_id: 'memoria', locator: 'p. 1', description: '', kind: 'documented_value' }],
      child: [
        { id: 'e2', source_id: 'memoria', locator: 'p. 1', description: '', kind: 'documented_value' },
        { id: 'e3', source_id: 'arq-02', locator: 'p. 1', description: '', kind: 'direct_measurement' },
      ],
    });
    expect(diff.changed[0].fields).toEqual(['formula', 'sources']);
    expect(diff.changed[0].sources).toEqual({ before: ['memoria'], after: ['arq-02', 'memoria'] });
  });
});

describe('variableRationale', () => {
  it('names the variable, the new and the old value and the reason', () => {
    expect(variableRationale({ name: 'frente', value: 40, unit: 'ml' }, 35, 'ml', ' Medido en terreno ')).toBe(
      'Variable frente: 35 ml (antes 40 ml). Medido en terreno',
    );
  });
});

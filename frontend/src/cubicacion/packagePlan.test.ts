import { describe, expect, it } from 'vitest';
import type { SourceVersion } from '../api/cubicacion';
import type { PackageArchive, PackageDocument } from '../api/expediente';
import { planPackage, roleFor } from './packagePlan';

const source = (id: string, extra: Partial<SourceVersion> = {}): SourceVersion => ({
  source_id: id,
  version_id: `${id}-v1`,
  name: `${id}.pdf`,
  revision: null,
  mime: 'application/pdf',
  allowed_roles: ['drawing', 'supporting_document'],
  status: 'ready',
  unavailable_reason: null,
  ...extra,
});

const doc = (id: string, path: string, extra: Partial<PackageDocument> = {}): PackageDocument => ({
  id,
  path,
  byte_size: 1,
  suggested_category: 'otro',
  category: null,
  decision: 'confirmado',
  reason: null,
  source_file_id: null,
  ...extra,
});

const archive = (id: string, created_at: string, documents: PackageDocument[]): PackageArchive => ({
  id,
  filename: `${id}.zip`,
  sha256: id,
  byte_size: 1,
  created_at,
  documents,
});

describe('planPackage', () => {
  it('sends every ready plan with its role and every text document, with no choice to make', () => {
    const plan = planPackage(
      [
        archive('a', '2026-12-19T10:00:00Z', [
          doc('arq', 'planos/ARQ-01.pdf', { category: 'arquitectura', source_file_id: 'S-ARQ' }),
          doc('eett', 'EETT.pdf', { category: 'especificaciones', source_file_id: 'S-EETT' }),
          doc('dxf', 'cad/fundaciones.dxf', { suggested_category: 'referencia' }),
          doc('memo', 'memoria.docx'),
        ]),
      ],
      [source('S-ARQ', { revision: 'C' }), source('S-EETT')],
    );
    expect(plan.sources).toEqual([
      { version_id: 'S-ARQ-v1', role: 'drawing' },
      { version_id: 'S-EETT-v1', role: 'supporting_document' },
    ]);
    expect(plan.documentIds).toEqual(['dxf', 'memo']);
    expect(plan.included.map((entry) => entry.state)).toEqual(['ready', 'ready', 'text', 'text']);
    expect(plan.included[0]).toMatchObject({ revision: 'C', category: 'arquitectura', archive: { id: 'a' } });
    expect(plan.excluded).toEqual([]);
    expect(plan.processing).toBe(0);
  });

  it('gives every member that stays out its own state: nothing is dropped', () => {
    const plan = planPackage(
      [
        archive('a', '2026-12-19T10:00:00Z', [
          doc('proc', 'planos/EST-01.pdf', { source_file_id: 'S-EST' }),
          doc('lost', 'planos/EST-02.pdf', { source_file_id: 'S-NOT-LISTED' }),
          doc('fail', 'planos/ELE-01.pdf', { source_file_id: 'S-ELE' }),
          doc('duda', 'anexo.pdf', { decision: 'dudoso' }),
          doc('pend', 'otro.pdf', { decision: 'pendiente' }),
          doc('desc', 'viejo.pdf', { decision: 'descartado' }),
          doc('noversion', 'planos/SAN-01.pdf'),
          doc('rar', 'fotos.rar'),
          doc('items', 'itemizado.xlsx', { category: 'itemizado' }),
        ]),
      ],
      [source('S-EST', { status: 'processing' }), source('S-ELE', { status: 'failed' })],
    );
    expect(plan.entries).toHaveLength(9);
    expect(Object.fromEntries(plan.entries.map((entry) => [entry.key, entry.state]))).toEqual({
      proc: 'processing',
      lost: 'processing',
      fail: 'failed',
      duda: 'doubtful',
      pend: 'pending_review',
      desc: 'discarded',
      noversion: 'no_version',
      rar: 'unreadable',
      items: 'item_list',
    });
    expect(plan.sources).toEqual([]);
    expect(plan.processing).toBe(2);
    expect(plan.itemLists.map((entry) => entry.key)).toEqual(['items']);
    expect(plan.excluded).toHaveLength(8);
  });

  it('keeps the newest copy of a path and marks the older one as replaced', () => {
    const plan = planPackage(
      [
        archive('old', '2026-12-18T10:00:00Z', [doc('old-dxf', 'cad/fund.dxf')]),
        archive('new', '2026-12-19T10:00:00Z', [doc('new-dxf', 'cad/fund.dxf')]),
      ],
      [],
    );
    expect(plan.documentIds).toEqual(['new-dxf']);
    expect(plan.entries.find((entry) => entry.key === 'old-dxf')?.state).toBe('replaced');
  });

  it('adds the plans uploaded on their own, ready or not, and leaves out what has no role', () => {
    const plan = planPackage(
      [archive('a', '2026-12-19T10:00:00Z', [doc('arq', 'ARQ.pdf', { source_file_id: 'S-PKG' })])],
      [
        source('S-PKG'),
        source('S-LOOSE'),
        source('S-WAIT', { status: 'processing' }),
        source('S-XLS', { status: 'unsupported', allowed_roles: [] }),
        source('S-NOROLE', { allowed_roles: [] }),
      ],
    );
    expect(plan.sources.map((chosen) => chosen.version_id)).toEqual(['S-PKG-v1', 'S-LOOSE-v1']);
    const loose = plan.entries.filter((entry) => entry.archive === null);
    expect(loose.map((entry) => [entry.key, entry.state])).toEqual([
      ['S-LOOSE-v1', 'ready'],
      ['S-WAIT-v1', 'processing'],
      ['S-XLS-v1', 'unsupported'],
      ['S-NOROLE-v1', 'unsupported'],
    ]);
  });

  it('sends one item list at most', () => {
    const lists = [source('L1', { allowed_roles: ['item_list'] }), source('L2', { allowed_roles: ['item_list', 'supporting_document'] }), source('L3', { allowed_roles: ['item_list'] })];
    const plan = planPackage([], lists);
    expect(plan.sources).toEqual([
      { version_id: 'L1-v1', role: 'item_list' },
      { version_id: 'L2-v1', role: 'supporting_document' },
    ]);
    expect(plan.entries.find((entry) => entry.key === 'L3-v1')?.state).toBe('unsupported');
  });
});

describe('roleFor', () => {
  it('reads a plan as a drawing and anything else as a supporting document when the source allows it', () => {
    expect(roleFor(source('a'), 'estructura')).toBe('drawing');
    expect(roleFor(source('a'), null)).toBe('drawing');
    expect(roleFor(source('a'), 'bases')).toBe('supporting_document');
    expect(roleFor(source('a', { allowed_roles: ['specification'] }), 'especificaciones')).toBe('specification');
    expect(roleFor(source('a', { allowed_roles: ['item_list', 'supporting_document'] }), 'itemizado')).toBe('item_list');
  });
});

import type { CubicacionApi, CubicacionItem, CubicacionRevisionDocument } from './cubicacion';
import { LOS_AROMOS } from './cubicacionMock';
import { ApiError } from './errors';
import {
  STATUS_03_TO_04,
  type EstudioApi,
  type ItemDefinition,
  type ItemOut,
  type PublicationItem,
  type PublicationOut,
  type RevisionOut,
} from './estudio';

export type MockEstudioOptions = {
  /** With `seed`, every project starts with the Los Aromos item list imported (version 1, no quantities). */
  seed?: boolean;
  /** Partidas each project starts with, by project id (overrides the seed). */
  items?: Record<string, ItemDefinition[]>;
  /** The simulated cubicación, read to publish a revision into the study. */
  cubicacion?: Pick<CubicacionApi, 'getRevision'>;
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

/** Illustrative chapter names of the simulation, by the first number of the code. */
const MOCK_CHAPTERS: Record<string, string> = {
  '1': 'Obras provisionales',
  '2': 'Movimiento de tierras y socalzado',
  '3': 'Obra gruesa',
  '4': 'Terminaciones',
  '5': 'Instalaciones sanitarias',
  '6': 'Instalaciones eléctricas',
  '7': 'Equipamiento y habilitación',
  '8': 'Obras exteriores',
};

const codeOf = (item: Pick<CubicacionItem, 'id' | 'source_item_id'>) => item.source_item_id ?? item.id;

/** The item list of a result document, as the study would import it (structure only, never quantities). */
export function definitionsFrom(doc: CubicacionRevisionDocument): ItemDefinition[] {
  return doc.items.map((item) => ({
    code: codeOf(item),
    description: item.description,
    unit: item.unit ?? 'gl',
    chapter: MOCK_CHAPTERS[codeOf(item).split('.')[0]] ?? null,
    origin: 'mandante',
    source: null,
  }));
}

type Snapshot = Omit<RevisionOut, 'version' | 'method' | 'reason' | 'reviewer' | 'created_at'>;

const initialSnapshot = (): Snapshot => ({
  status: 'pendiente',
  quantity: null,
  scope: null,
  criterion: null,
  formula: null,
  formula_proposal: null,
  contributions: [],
  missing: ['Falta determinar el alcance, medir y revisar la partida.'],
  assumptions: [],
  limitations: [],
  observations: [],
  approval: 'pendiente',
  inclusion: 'pendiente',
  inclusion_reason: null,
});

type StoredItem = { definition: ItemDefinition; id: string; position: number; revisions: RevisionOut[] };
type ProjectState = { items: StoredItem[]; publications: Map<string, PublicationOut & { held: Map<string, Snapshot> }> };

/** Units the backend treats as the same (`unit_key`). */
const UNIT_ALIASES: Record<string, string> = { ml: 'm', mts: 'm', ea: 'un', und: 'un', u: 'un' };
const unitKey = (unit: string) => {
  const key = unit.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? key;
};

/** The proposal a result item becomes (adapter 03 → 04 of the design, simplified). */
function proposalFrom(item: CubicacionItem): Snapshot {
  const status = STATUS_03_TO_04[item.status];
  const missing = item.missing_information ?? [];
  return {
    ...initialSnapshot(),
    status,
    quantity: status === 'pendiente' || item.quantity === null ? null : String(item.quantity),
    scope: item.scope ?? null,
    formula: item.formula ?? null,
    contributions: (item.formula_inputs ?? []).map((input) => ({
      name: input.name,
      value: String(input.value),
      unit: input.unit,
      evidence_ids: input.evidence_ids ?? [],
    })),
    missing: status === 'pendiente' && missing.length === 0 ? ['Falta cuantificar la partida.'] : missing,
    assumptions: item.assumptions ?? [],
    limitations: item.dependencies ?? [],
  };
}

/** The content of a revision, without its identity. */
const snapshotOf = ({ version: _v, method: _m, reason: _r, reviewer: _w, created_at: _c, ...rest }: RevisionOut): Snapshot => rest;

const HUMAN = new Set<RevisionOut['method']>(['cubicacion', 'decision']);
const sameContent = (a: Snapshot, b: Snapshot) => {
  const strip = ({ approval: _a, inclusion: _i, inclusion_reason: _r, ...rest }: Snapshot) => JSON.stringify(rest);
  return strip(a) === strip(b);
};

/**
 * The study in memory. Decisions follow the backend: they need the current version (409 `study_revision_changed`
 * with `details.current_version` otherwise) and approving needs a quantity (422 `invalid_study`). The publication
 * 03 → 04 is simulated here only (TODO G06 in `estudio.ts`).
 */
export function createMockEstudio(options: MockEstudioOptions = {}): EstudioApi & { bump(projectId: string, itemId: string): void } {
  const projects = new Map<string, ProjectState>();
  const delayMs = options.delayMs ?? 0;
  let counter = 0;
  const uuid = options.uuid ?? (() => `mock-study-${(counter += 1)}`);
  const now = options.now ?? (() => new Date());
  const wait = <T>(value: () => T | Promise<T>): Promise<T> =>
    new Promise((resolve, reject) => setTimeout(() => Promise.resolve().then(value).then(resolve, reject), delayMs));

  function state(projectId: string): ProjectState {
    let found = projects.get(projectId);
    if (found) return found;
    const definitions = options.items?.[projectId] ?? (options.seed ? definitionsFrom(LOS_AROMOS) : []);
    const created = now().toISOString();
    found = {
      items: definitions.map((definition, index) => ({
        definition,
        id: `study-${projectId}-${definition.code}`,
        position: index + 1,
        revisions: [{ version: 1, method: 'importacion', reason: 'Carga del itemizado', reviewer: null, created_at: created, ...initialSnapshot() }],
      })),
      publications: new Map(),
    };
    projects.set(projectId, found);
    return found;
  }

  const latest = (stored: StoredItem) => stored.revisions[stored.revisions.length - 1];
  const out = (stored: StoredItem): ItemOut =>
    structuredClone({
      code: stored.definition.code,
      description: stored.definition.description,
      unit: stored.definition.unit,
      chapter: stored.definition.chapter ?? null,
      origin: stored.definition.origin ?? 'mandante',
      source: stored.definition.source ?? null,
      id: stored.id,
      position: stored.position,
      review: latest(stored),
    });

  function findItem(projectId: string, itemId: string): StoredItem {
    const found = state(projectId).items.find((stored) => stored.id === itemId);
    if (!found) throw new ApiError(404, 'not_found', 'partida no existe');
    return found;
  }

  function current(stored: StoredItem, version: number): RevisionOut {
    const head = latest(stored);
    if (head.version !== version) throw new ApiError(409, 'study_revision_changed', 'revision changed', { current_version: head.version });
    return head;
  }

  function save(stored: StoredItem, method: RevisionOut['method'], reason: string, reviewer: string | null, snapshot: Snapshot): ItemOut {
    stored.revisions.push({ ...snapshot, version: latest(stored).version + 1, method, reason, reviewer, created_at: now().toISOString() });
    return out(stored);
  }

  return {
    listItems: (projectId) => wait(() => state(projectId).items.map(out)),
    listItemRevisions: (projectId, itemId) => wait(() => structuredClone(findItem(projectId, itemId).revisions)),
    decide: (projectId, itemId, decision) =>
      wait(() => {
        const stored = findItem(projectId, itemId);
        const head = current(stored, decision.version);
        if (!decision.approval && !decision.inclusion) throw new ApiError(422, 'validation_error', 'indique al menos una decisión');
        if (decision.approval === 'aprobado' && head.quantity === null) throw new ApiError(422, 'invalid_study', 'quantity required');
        const next: Snapshot = snapshotOf(head);
        if (decision.approval) next.approval = decision.approval;
        if (decision.inclusion) {
          next.inclusion = decision.inclusion;
          next.inclusion_reason = decision.reason;
        }
        return save(stored, 'decision', decision.reason, decision.reviewer, next);
      }),
    reviewQuantity: (projectId, itemId, review) =>
      wait(() => {
        const stored = findItem(projectId, itemId);
        current(stored, review.version);
        return save(stored, 'cubicacion', review.reason, review.reviewer, {
          ...initialSnapshot(),
          status: review.status,
          quantity: review.quantity ?? null,
          scope: review.scope,
          criterion: review.criterion ?? null,
          formula: review.formula ?? null,
          missing: review.missing ?? [],
          assumptions: review.assumptions ?? [],
          observations: review.observations ?? [],
        });
      }),

    publicationAvailable: true,
    publishRevision: (projectId, revisionId) =>
      wait(async () => {
        const study = state(projectId);
        const existing = study.publications.get(revisionId);
        if (existing) return structuredClone({ ...existing, held: undefined });
        if (!options.cubicacion) throw new ApiError(404, 'not_found', 'no cubicacion');
        const revision = await options.cubicacion.getRevision(projectId, revisionId);
        if (revision.status !== 'completed') throw new ApiError(409, 'revision_not_completed', 'not completed');
        const results = new Map(revision.result.items.map((item) => [codeOf(item), item]));
        const held = new Map<string, Snapshot>();
        const items: PublicationItem[] = [];
        for (const stored of study.items) {
          const head = latest(stored);
          const source = results.get(stored.definition.code);
          const base = { code: stored.definition.code, item_id: stored.id, base_version: head.version, new_version: null };
          if (!source) {
            items.push({ ...base, outcome: 'not_delivered' });
            continue;
          }
          if (source.unit && unitKey(source.unit) !== unitKey(stored.definition.unit)) {
            items.push({ ...base, outcome: 'rejected_unit' });
            continue;
          }
          const proposal = proposalFrom(source);
          if (sameContent(proposal, snapshotOf(head))) items.push({ ...base, outcome: 'unchanged' });
          else if (HUMAN.has(head.method)) {
            held.set(stored.id, proposal);
            items.push({ ...base, outcome: 'held_human_revision' });
          } else {
            save(stored, 'propuesta', `Cubicación revisión ${revision.revision_number}`, null, proposal);
            items.push({ ...base, outcome: 'published', new_version: latest(stored).version });
          }
        }
        const known = new Set(study.items.map((stored) => stored.definition.code));
        for (const code of results.keys()) if (!known.has(code)) items.push({ code, item_id: null, outcome: 'unmatched_code', base_version: null, new_version: null });
        const counts: PublicationOut['counts'] = {};
        for (const entry of items) counts[entry.outcome] = (counts[entry.outcome] ?? 0) + 1;
        const publication = { id: uuid(), revision_id: revisionId, status: 'published' as const, adapter_version: '1', counts, items, created_at: now().toISOString(), held };
        study.publications.set(revisionId, publication);
        return structuredClone({ ...publication, held: undefined });
      }),
    getPublication: (projectId, revisionId) =>
      wait(() => {
        const found = state(projectId).publications.get(revisionId);
        return found ? structuredClone({ ...found, held: undefined }) : null;
      }),
    adoptProposal: (projectId, itemId, publicationId, input) =>
      wait(() => {
        const stored = findItem(projectId, itemId);
        const publication = [...state(projectId).publications.values()].find((entry) => entry.id === publicationId);
        const proposal = publication?.held.get(itemId);
        if (!publication || !proposal) throw new ApiError(404, 'not_found', 'proposal not found');
        current(stored, input.version);
        publication.held.delete(itemId);
        return save(stored, 'cubicacion', input.reason, input.reviewer, proposal);
      }),

    /** Test hook: another person saved a revision of the partida (to simulate a version conflict). */
    bump(projectId, itemId) {
      const stored = findItem(projectId, itemId);
      save(stored, 'decision', 'Cambio de otra persona', 'otra persona', snapshotOf(latest(stored)));
    },
  };
}

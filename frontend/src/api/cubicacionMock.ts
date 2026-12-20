import baseFixture from '../cubicacion/fixtures/los-aromos-result.json';
import refinedFixture from '../cubicacion/fixtures/los-aromos-refined-result.json';
import { parseQkey, qkey, uomFamily, type UomFamily } from '../domain/quantityMatrix';
import type { ApiClient } from './client';
import {
  isRunning,
  measuredRef,
  type CreateFeedbackInput,
  type CreateRevisionInput,
  type CubicacionApi,
  type CubicacionItem,
  type CubicacionItemStatus,
  type CubicacionRevisionDocument,
  type FeedbackOutcome,
  type Revision,
  type RevisionFailure,
  type RevisionSummary,
  type ReviewFeedback,
  type SourceRole,
  type SourceVersion,
} from './cubicacion';
import { ApiError } from './errors';
import type { MockTakeoffBridge } from './mock';

/** The Los Aromos result of the reference (spec 009), the first completed revision of every simulated project. */
export const LOS_AROMOS = baseFixture as unknown as CubicacionRevisionDocument;
/** The same result after the illustrative correction of item 1.2 (164 → 166 ml). */
const LOS_AROMOS_REFINED = refinedFixture as unknown as CubicacionRevisionDocument;

/** Fixed id of the seeded revision, so a link to it survives a reload of the simulated app. */
export const SEEDED_REVISION_ID = '00000000-0000-4000-8000-000000000010';

const FIXTURE_SOURCES: { source_id: string; name: string; role: SourceRole }[] = [
  { source_id: 'itemizado:json', name: 'itemizado.json', role: 'item_list' },
  { source_id: 'memoria:pdf', name: 'memoria.pdf', role: 'specification' },
  ...['ARQ-01_Planta_Tipo', 'ARQ-02_Planta_Subterraneo', 'ARQ-03_Corte', 'ELE-01_Planta_Electrica', 'ELE-02_Unilineal', 'EST-01_Planta_Estructura', 'SAN-01_Planta_Sanitaria'].flatMap(
    (sheet) => {
      const code = sheet.split('_')[0];
      return (['dxf', 'pdf'] as const).map((ext) => ({ source_id: `${code}:${ext}`, name: `planos/${sheet}.${ext}`, role: 'drawing' as const }));
    },
  ),
];

const MIME: Record<string, string> = { json: 'application/json', pdf: 'application/pdf', dxf: 'image/vnd.dxf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const mimeOf = (name: string) => MIME[name.split('.').pop() ?? ''] ?? 'application/octet-stream';

/** The sixteen sources of the fixture, ready, plus two that cannot be chosen. */
export const MOCK_SOURCES: SourceVersion[] = [
  ...FIXTURE_SOURCES.map((source, index) => ({
    ...source,
    version_id: `example-source-${index + 1}-v1`,
    revision: null,
    mime: mimeOf(source.name),
    allowed_roles: [source.role],
    status: 'ready' as const,
    unavailable_reason: null,
  })),
  {
    source_id: 'ARQ-04:pdf',
    version_id: 'example-source-17-v1',
    name: 'planos/ARQ-04_Elevaciones.pdf',
    revision: 'B',
    mime: 'application/pdf',
    allowed_roles: ['drawing'],
    status: 'processing',
    unavailable_reason: null,
  },
  {
    source_id: 'oferta:xlsx',
    version_id: 'example-source-18-v1',
    name: 'oferta-subcontrato.xlsx',
    revision: null,
    mime: mimeOf('oferta-subcontrato.xlsx'),
    allowed_roles: [],
    status: 'unsupported',
    unavailable_reason: 'format_not_supported',
  },
];

export type MockCubicacionOptions = {
  /** Every project starts with the Los Aromos revision, completed. */
  seed?: boolean;
  /** Calls (history or detail) a new revision stays pending before it ends. */
  pollsToComplete?: number;
  /** A failure for this input, or null to complete it. */
  fail?: (input: CreateRevisionInput) => RevisionFailure | null;
  delayMs?: number;
  uuid?: () => string;
  now?: () => Date;
};

/**
 * A manual revision keeps, while it is a draft, its working document (the parent's, pointing to the copied
 * conditions) and what each measured reference totalled when it was copied.
 */
type Stored = { revision: Revision; polls: number; work?: CubicacionRevisionDocument; baseline?: Map<string, number | null> };
type ProjectState = { revisions: Stored[]; feedback: ReviewFeedback[]; keys: Map<string, string> };

const invalid = (code: string, message: string, status = 422) => new ApiError(status, code, message);

/** The family of each unit of the result, to pair an item with a quantity of the takeoff. */
const RESULT_UNIT_FAMILY: Record<string, UomFamily> = { ml: 'length', m2: 'area', m3: 'volume', un: 'count' };
/** A takeoff unit in the unit of the result of its family (ml, m², m³, un). */
const TO_RESULT_UNIT: Record<string, { family: UomFamily; factor: number }> = {
  LM: { family: 'length', factor: 1 },
  LF: { family: 'length', factor: 0.3048 },
  SM: { family: 'area', factor: 1 },
  SF: { family: 'area', factor: 0.09290304 },
  M3: { family: 'volume', factor: 1 },
  CY: { family: 'volume', factor: 0.764555 },
  CF: { family: 'volume', factor: 0.0283168 },
  EA: { family: 'count', factor: 1 },
};
const refKey = (ref: { condition_id: string; qkey: string }) => `${ref.condition_id}|${ref.qkey}`;
const round2 = (value: number) => Math.round(value * 100) / 100;


const STATUSES: CubicacionItemStatus[] = ['measured', 'calculated', 'estimated', 'partial', 'pending'];

function countStatuses(items: CubicacionItem[]): Record<CubicacionItemStatus, number> {
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0])) as Record<CubicacionItemStatus, number>;
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** The child result: the parent with each selected feedback applied, as the worker would. */
export function applyFeedback(parent: CubicacionRevisionDocument, feedback: readonly ReviewFeedback[]): CubicacionRevisionDocument {
  const doc = structuredClone(parent);
  const outcomes: FeedbackOutcome[] = [];
  for (const fb of feedback) {
    const itemId = fb.target.type === 'item' ? fb.target.id : undefined;
    const index = itemId === undefined ? -1 : doc.items.findIndex((item) => item.id === itemId);
    const item = index >= 0 ? doc.items[index] : undefined;
    const outcome = (status: FeedbackOutcome['status'], reason: string) =>
      outcomes.push({ feedback_id: fb.id, status, reason, ...(itemId ? { item_id: itemId } : {}) });
    if (fb.action === 'add_note' || fb.action === 'request_evidence' || !item) {
      outcome('needs_review', 'Queda anotado para revisarlo; no cambia cantidades.');
      continue;
    }
    switch (fb.action) {
      case 'edit_quantity': {
        const refined = LOS_AROMOS_REFINED.items.find((candidate) => candidate.id === item.id);
        if (refined && refined.quantity === fb.corrected_quantity && refined.unit === fb.corrected_unit) {
          doc.items[index] = structuredClone(refined);
          outcome('applied', 'Se aplicó el escenario de predio indicado. Falta el levantamiento de deslindes.');
        } else {
          doc.items[index] = {
            ...item,
            quantity: fb.corrected_quantity,
            unit: fb.corrected_unit,
            // A correction is still not a measurement: the status never goes up to measured.
            status: item.status === 'pending' ? 'estimated' : item.status,
            formula: undefined,
            assumptions: [`Corrección del revisor: ${fb.rationale}`, ...(item.assumptions ?? [])],
          };
          outcome('applied', 'Se aplicó la cantidad corregida; sigue sin medición directa.');
        }
        break;
      }
      case 'edit_scope':
        doc.items[index] = { ...item, scope: fb.corrected_scope };
        outcome('applied', 'Se aplicó el alcance corregido.');
        break;
      case 'accept':
        outcome('applied', 'La partida se mantiene como estaba.');
        break;
      case 'reject':
        doc.items.splice(index, 1);
        outcome('applied', 'Se quitó la partida de la revisión.');
        break;
    }
  }
  doc.feedback_outcomes = outcomes;
  doc.summary = { ...doc.summary, counts: countStatuses(doc.items) };
  return doc;
}

const measuredStatus = (status: CubicacionItemStatus) => status === 'measured' || status === 'partial' || status === 'pending';

/**
 * Closing a manual draft without the model (contract 03 §3), simplified: a measured item takes what its copied
 * partida measures now (the parent's quantity plus what the edition changed, so what was not touched stays the same;
 * nothing measurable → pending), then the feedback of the draft applies directly.
 */
export function closeDocument(
  work: CubicacionRevisionDocument,
  feedback: readonly ReviewFeedback[],
  measureNow: ((conditionId: string, key: string) => number | null | undefined) | null,
  baseline: ReadonlyMap<string, number | null>,
): CubicacionRevisionDocument {
  const doc = structuredClone(work);
  const edited: string[] = [];
  const measured = new Set<string>();
  doc.items = doc.items.map((item) => {
    const ref = measuredRef(doc, item);
    if (!ref || !measureNow) return item;
    measured.add(item.id);
    const now = measureNow(ref.condition_id, ref.qkey);
    const unit = TO_RESULT_UNIT[parseQkey(ref.qkey).uom];
    let next: CubicacionItem;
    if (now === undefined || now === null) next = { ...item, quantity: null, status: 'pending' };
    else if (!unit || RESULT_UNIT_FAMILY[item.unit ?? ''] !== unit.family) next = item;
    else {
      const before = baseline.get(refKey(ref));
      const quantity = item.quantity === null || before === undefined || before === null ? now * unit.factor : item.quantity + (now - before) * unit.factor;
      next = { ...item, quantity: round2(Math.max(0, quantity)), status: item.status === 'pending' ? 'measured' : item.status };
    }
    if (next.quantity !== item.quantity || next.status !== item.status) edited.push(item.id);
    return next;
  });

  const outcomes: FeedbackOutcome[] = [];
  const last = new Map<string, number>();
  for (const fb of feedback) {
    if (fb.target.type !== 'item' || !['edit_quantity', 'edit_scope', 'reject'].includes(fb.action)) continue;
    const itemId = fb.target.id;
    const push = (status: FeedbackOutcome['status'], reason: string) => {
      const key = `${itemId}|${fb.action}`;
      const previous = last.get(key);
      if (previous !== undefined) outcomes[previous] = { ...outcomes[previous], status: 'superseded', reason: 'La reemplazó una corrección posterior.' };
      last.set(key, outcomes.length);
      outcomes.push({ feedback_id: fb.id, status, reason, item_id: itemId });
    };
    const index = doc.items.findIndex((item) => item.id === itemId);
    if (index < 0) {
      outcomes.push({ feedback_id: fb.id, status: 'superseded', reason: 'La partida ya no está en la revisión.', item_id: itemId });
      continue;
    }
    const item = doc.items[index];
    if (fb.action === 'edit_quantity') {
      if (measured.has(item.id)) {
        push('needs_review', 'La partida se mide en el plano: manda el takeoff.');
        continue;
      }
      doc.items[index] = { ...item, quantity: fb.corrected_quantity, unit: fb.corrected_unit, status: item.status === 'pending' ? 'estimated' : item.status };
      push('applied', 'Se aplicó la cantidad corregida a mano.');
    } else if (fb.action === 'edit_scope') {
      doc.items[index] = { ...item, scope: fb.corrected_scope };
      push('applied', 'Se aplicó el alcance corregido a mano.');
    } else {
      doc.items.splice(index, 1);
      push('applied', 'Se quitó la partida de la revisión.');
    }
  }
  doc.feedback_outcomes = outcomes;
  doc.summary = { ...doc.summary, counts: countStatuses(doc.items) };
  doc.diagnostics = { ...(doc.diagnostics ?? {}), edicion_manual: edited };
  return doc;
}

const summaryOf = ({ id, project_id, revision_number, based_on_revision_id, origin, created_at, status }: Revision): RevisionSummary => ({
  id,
  project_id,
  revision_number,
  based_on_revision_id,
  origin,
  created_at,
  status,
});

/**
 * Cubicación in memory. A new revision stays pending for a few calls, then completes from the fixture (or its child
 * with the feedback applied), or fails when `fail` says so. Evidence on sheet ARQ-01 opens the first sheet of the
 * project, and the first partida of the project when there is one.
 */
export function createMockCubicacion(
  api: Pick<ApiClient, 'listPages' | 'listConditions'>,
  options: MockCubicacionOptions = {},
  /** The simulated takeoff, where «Editar» copies the partidas. Without it, an edition copies nothing. */
  takeoff?: MockTakeoffBridge,
): CubicacionApi {
  const delayMs = options.delayMs ?? 0;
  const pollsToComplete = options.pollsToComplete ?? 2;
  const uuid = options.uuid ?? (() => crypto.randomUUID());
  const now = options.now ?? (() => new Date());
  const projects = new Map<string, ProjectState>();

  const respond = async <T>(value: () => T | Promise<T>): Promise<T> => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    else await Promise.resolve();
    return structuredClone(await value());
  };

  /** The evidence of the fixture that can open a sheet of this project. */
  async function linked(projectId: string, doc: CubicacionRevisionDocument): Promise<CubicacionRevisionDocument> {
    const pages = await api.listPages(projectId).catch(() => []);
    const conditions = await api.listConditions(projectId).catch(() => []);
    const page = pages.find((candidate) => candidate.status === 'ready');
    if (!page) return doc;
    const out = structuredClone(doc);
    const owner = new Map(out.items.flatMap((item) => item.evidence_ids.map((id) => [id, item] as const)));
    const quantities = conditions.flatMap((condition) => condition.quantities.map((spec) => ({ condition, spec, family: uomFamily(condition.kind, spec.type) })));
    for (const evidence of out.evidence) {
      if (!evidence.locator.startsWith('ARQ-01')) continue;
      evidence.page_id = page.id;
      // The partida of the takeoff that measures the same thing as the item (its unit), else the first one.
      const item = owner.get(evidence.id);
      const family = item?.unit ? RESULT_UNIT_FAMILY[item.unit] : undefined;
      const match = family ? quantities.find((candidate) => candidate.family === family) : undefined;
      const chosen = match ?? quantities[0];
      if (!chosen) continue;
      evidence.takeoff_ref = { condition_id: chosen.condition.id, qkey: qkey(chosen.spec) };
      // A measured item paired with a partida of its unit is a direct measurement of the takeoff.
      if (match && item && measuredStatus(item.status)) evidence.kind = 'direct_measurement';
    }
    return out;
  }

  async function project(projectId: string): Promise<ProjectState> {
    let state = projects.get(projectId);
    if (state) return state;
    state = { revisions: [], feedback: [], keys: new Map() };
    projects.set(projectId, state);
    if (options.seed) {
      const sources = MOCK_SOURCES.filter((source) => source.status === 'ready').map((source) => ({ version_id: source.version_id, role: source.allowed_roles[0] }));
      state.revisions.push({
        polls: 0,
        revision: {
          id: SEEDED_REVISION_ID,
          project_id: projectId,
          revision_number: 1,
          based_on_revision_id: null,
          origin: 'agent',
          created_at: new Date(now().getTime() - 86_400_000).toISOString(),
          input: { sources: sources as CreateRevisionInput['sources'], scope: 'Mantener el alcance del itemizado.' },
          status: 'completed',
          result: await linked(projectId, LOS_AROMOS),
          error: null,
        },
      });
    }
    return state;
  }

  function find(state: ProjectState, revisionId: string): Stored {
    const found = state.revisions.find((stored) => stored.revision.id === revisionId);
    if (!found) throw invalid('not_found', 'revision not found', 404);
    return found;
  }

  if (takeoff) takeoff.revisionStatus = (projectId, revisionId) => projects.get(projectId)?.revisions.find((stored) => stored.revision.id === revisionId)?.revision.status ?? null;

  const nextNumber = (state: ProjectState) => Math.max(0, ...state.revisions.map((stored) => stored.revision.revision_number)) + 1;

  /** One more call: a running revision ends once it has been asked enough times. */
  async function advance(projectId: string, state: ProjectState, stored: Stored): Promise<void> {
    const { revision } = stored;
    if (!isRunning(revision.status)) return;
    stored.polls += 1;
    if (stored.polls === 1 && revision.status === 'pending') {
      stored.revision = { ...revision, status: 'running', result: null, error: null };
      return;
    }
    if (stored.polls < pollsToComplete) return;
    if (!revision.input) return;
    const failure = options.fail?.(revision.input) ?? null;
    if (failure) {
      stored.revision = { ...revision, status: 'failed', result: null, error: failure };
      return;
    }
    let doc: CubicacionRevisionDocument = LOS_AROMOS;
    if (revision.input.based_on_revision_id) {
      const parent = find(state, revision.input.based_on_revision_id).revision;
      const ids = new Set(revision.input.feedback_ids);
      if (parent.result) doc = applyFeedback(parent.result, state.feedback.filter((fb) => ids.has(fb.id)));
    }
    stored.revision = { ...revision, status: 'completed', result: await linked(projectId, doc), error: null };
  }

  function validate(state: ProjectState, input: CreateRevisionInput): void {
    if (!input.sources?.length) throw invalid('validation_error', 'at least one source');
    const seen = new Set<string>();
    for (const selected of input.sources) {
      const source = MOCK_SOURCES.find((candidate) => candidate.version_id === selected.version_id);
      if (!source || source.status !== 'ready' || !source.allowed_roles.includes(selected.role)) throw invalid('validation_error', 'source not eligible');
      if (seen.has(selected.version_id)) throw invalid('validation_error', 'duplicate source');
      seen.add(selected.version_id);
    }
    if (input.sources.filter((selected) => selected.role === 'item_list').length > 1) throw invalid('validation_error', 'one item list at most');
    if (input.based_on_revision_id) {
      const parent = find(state, input.based_on_revision_id).revision;
      if (parent.status !== 'completed') throw invalid('revision_not_completed', 'parent not completed', 409);
      for (const feedbackId of input.feedback_ids) {
        if (!state.feedback.some((fb) => fb.id === feedbackId && fb.revision_id === parent.id)) throw invalid('validation_error', 'feedback of another revision');
      }
    }
  }

  return {
    listSources: (projectId) => respond(async () => (await project(projectId), MOCK_SOURCES)),

    listRevisions: (projectId) =>
      respond(async () => {
        const state = await project(projectId);
        for (const stored of state.revisions) await advance(projectId, state, stored);
        return state.revisions.map((stored) => summaryOf(stored.revision)).sort((a, b) => b.revision_number - a.revision_number);
      }),

    createRevision: (projectId, input, idempotencyKey) =>
      respond(async () => {
        const state = await project(projectId);
        const known = state.keys.get(idempotencyKey);
        if (known) return summaryOf(find(state, known).revision);
        if (state.revisions.some((stored) => isRunning(stored.revision.status))) throw invalid('cubicacion_busy', 'a revision is running', 409);
        validate(state, input);
        const revision: Revision = {
          id: uuid(),
          project_id: projectId,
          revision_number: nextNumber(state),
          based_on_revision_id: input.based_on_revision_id ?? null,
          origin: 'agent',
          created_at: now().toISOString(),
          input: structuredClone(input),
          status: 'pending',
          result: null,
          error: null,
        };
        state.revisions.push({ revision, polls: 0 });
        state.keys.set(idempotencyKey, revision.id);
        return summaryOf(revision);
      }),

    getRevision: (projectId, revisionId) =>
      respond(async () => {
        const state = await project(projectId);
        const stored = find(state, revisionId);
        await advance(projectId, state, stored);
        return stored.revision;
      }),

    listFeedback: (projectId, revisionId) =>
      respond(async () => {
        const state = await project(projectId);
        find(state, revisionId);
        return state.feedback.filter((fb) => fb.revision_id === revisionId);
      }),

    createFeedback: (projectId, revisionId, input: CreateFeedbackInput, idempotencyKey) =>
      respond(async () => {
        const state = await project(projectId);
        const known = state.keys.get(idempotencyKey);
        if (known) {
          const existing = state.feedback.find((fb) => fb.id === known);
          if (existing) return existing;
        }
        const stored = find(state, revisionId);
        const { revision } = stored;
        // On a draft, the feedback is checked against its working document.
        const doc = revision.status === 'completed' ? revision.result : revision.status === 'draft' ? stored.work : undefined;
        if (!doc) throw invalid('revision_not_completed', 'revision not completed nor draft', 409);
        if (input.target.type === 'item' && !doc.items.some((item) => item.id === input.target.id)) throw invalid('validation_error', 'target not in the revision');
        if (input.action === 'edit_quantity') {
          if (!Number.isFinite(input.corrected_quantity) || input.corrected_quantity < 0) throw invalid('validation_error', 'quantity');
          if (!input.corrected_unit.trim() || !input.rationale.trim()) throw invalid('validation_error', 'unit and rationale are required');
        }
        if (input.action === 'edit_scope' && !input.corrected_scope.trim()) throw invalid('validation_error', 'scope is required');
        const feedback = { ...structuredClone(input), id: uuid(), revision_id: revisionId, actor_id: 'mock-user', created_at: now().toISOString() } as ReviewFeedback;
        state.feedback.push(feedback);
        state.keys.set(idempotencyKey, feedback.id);
        return feedback;
      }),

    editRevision: (projectId, revisionId, idempotencyKey) =>
      respond(async () => {
        const state = await project(projectId);
        const parent = find(state, revisionId).revision;
        const known = state.keys.get(idempotencyKey);
        if (known) {
          const existing = find(state, known).revision;
          if (existing.origin !== 'manual' || existing.based_on_revision_id !== revisionId) throw invalid('idempotency_conflict', 'key used for another revision', 409);
          return summaryOf(existing);
        }
        if (parent.status !== 'completed') throw invalid('revision_not_completed', 'only a completed revision can be edited', 409);
        const id = uuid();
        const revision: Revision = {
          id,
          project_id: projectId,
          revision_number: nextNumber(state),
          based_on_revision_id: parent.id,
          origin: 'manual',
          created_at: now().toISOString(),
          input: null,
          status: 'draft',
          result: null,
          error: null,
        };
        // The working document: the parent's, pointing to the copies of its partidas in the scope of the draft.
        const work = structuredClone(parent.result);
        work.feedback_outcomes = [];
        const refs = work.evidence.flatMap((evidence) => (evidence.takeoff_ref ? [evidence.takeoff_ref] : []));
        const copies = takeoff?.copyConditions(projectId, [...new Set(refs.map((ref) => ref.condition_id))], id, parent.id) ?? new Map<string, string>();
        const baseline = new Map<string, number | null>();
        for (const evidence of work.evidence) {
          const ref = evidence.takeoff_ref;
          if (!ref) continue;
          const copied = copies.get(ref.condition_id);
          if (copied) evidence.takeoff_ref = { condition_id: copied, qkey: ref.qkey };
          if (takeoff && evidence.takeoff_ref) baseline.set(refKey(evidence.takeoff_ref), takeoff.total(evidence.takeoff_ref.condition_id, ref.qkey) ?? null);
        }
        state.revisions.push({ revision, polls: 0, work, baseline });
        state.keys.set(idempotencyKey, id);
        return summaryOf(revision);
      }),

    closeRevision: (projectId, revisionId) =>
      respond(async () => {
        const state = await project(projectId);
        const stored = find(state, revisionId);
        if (stored.revision.status !== 'draft' || !stored.work) throw invalid('revision_not_draft', 'revision is not a draft', 409);
        const feedback = state.feedback.filter((fb) => fb.revision_id === revisionId);
        const result = closeDocument(stored.work, feedback, takeoff ? takeoff.total : null, stored.baseline ?? new Map());
        stored.revision = { ...stored.revision, status: 'completed', result, error: null };
        stored.work = undefined;
        return stored.revision;
      }),
  };
}

import baseFixture from '../cubicacion/fixtures/los-aromos-result.json';
import refinedFixture from '../cubicacion/fixtures/los-aromos-refined-result.json';
import { qkey } from '../domain/quantityMatrix';
import type { ApiClient } from './client';
import {
  isRunning,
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

type Stored = { revision: Revision; polls: number };
type ProjectState = { revisions: Stored[]; feedback: ReviewFeedback[]; keys: Map<string, string> };

const invalid = (code: string, message: string, status = 422) => new ApiError(status, code, message);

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
export function createMockCubicacion(api: Pick<ApiClient, 'listPages' | 'listConditions'>, options: MockCubicacionOptions = {}): CubicacionApi {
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
    const condition = conditions[0];
    const out = structuredClone(doc);
    for (const evidence of out.evidence) {
      if (!evidence.locator.startsWith('ARQ-01')) continue;
      evidence.page_id = page.id;
      if (condition?.quantities[0]) evidence.takeoff_ref = { condition_id: condition.id, qkey: qkey(condition.quantities[0]) };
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
      if (parent.status !== 'completed') throw invalid('validation_error', 'parent not completed');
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
          revision_number: Math.max(0, ...state.revisions.map((stored) => stored.revision.revision_number)) + 1,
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
        const revision = find(state, revisionId).revision;
        if (revision.status !== 'completed') throw invalid('validation_error', 'revision not completed');
        if (input.target.type === 'item' && !revision.result.items.some((item) => item.id === input.target.id)) throw invalid('not_found', 'item not found', 404);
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
  };
}

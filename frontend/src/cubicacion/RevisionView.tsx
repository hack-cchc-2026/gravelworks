import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import {
  isRunning,
  type CreateRevisionInput,
  type CubicacionItem,
  type CubicacionRevisionDocument,
  type Revision,
  type RevisionManifest,
  type ReviewFeedback,
} from '../api/cubicacion';
import { DOC_STATE_LABEL, plural, shortSha } from './manifestFormat';
import { usePages } from '../api/queries';
import { paths } from '../app/paths';
import { ComparePanel } from './ComparePanel';
import { AgentNotes } from './AgentNotes';
import { ApproveRevision } from './ApproveRevision';
import { Sparkles } from 'lucide-react';
import { openCopiloto } from '../copiloto/context';
import { failureText, formatAmount, ITEM_STATUS_LABEL, ITEM_STATUS_TONE, itemCode, REVISION_STATUS_LABEL, REVISION_STATUS_TONE, feedbackSummary, unitLabel } from './format';
import { ItemPanel } from './ItemPanel';
import { useCloseCubicacion, useCreateCubicacion, useCubicacion, useCubicacionFeedback, useEditCubicacion, usePublishRevision, useStudyItems, useStudyPublication } from './queries';
import { ErrorAlert } from '../ui/ErrorAlert';
import type { PublicationOut } from '../api/estudio';
import { CoverageSummary, FilteredStudy, StudyFiltersBar, StudyTable } from './StudyResult';
import { publicationCounts, publicationErrorMessage, PUBLICATION_STATUS_LABEL, PUBLICATION_STATUS_TONE, rejectionLabel, studyErrorMessage } from './studyFormat';
import { joinStudy, NO_FILTERS, type StudyFilters, type StudyRow } from './studyJoin';

/** HU-21: ask for a child revision that incorporates the chosen corrections. */
function RefineCard({ projectId, revision, feedback }: { projectId: string; revision: Revision; feedback: readonly ReviewFeedback[] }) {
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  if (!revision.input) return null;
  const chosen = feedback.filter((fb) => !excluded.has(fb.id));

  async function refine() {
    if (!revision.input) return;
    setProblem(null);
    const input: CreateRevisionInput = {
      sources: revision.input.sources,
      ...(revision.input.document_ids?.length ? { document_ids: revision.input.document_ids } : {}),
      ...(revision.input.scope ? { scope: revision.input.scope } : {}),
      based_on_revision_id: revision.id,
      feedback_ids: chosen.map((fb) => fb.id),
    };
    try {
      const child = await create.mutateAsync(input);
      navigate(paths.cubicacionRevision(projectId, child.id));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <section className="gw-card gw-card--pad gw-cub__refine" aria-label="Correcciones de la revisión">
      <div className="gw-cub__head">
        <h2>Correcciones ({feedback.length})</h2>
        <button type="button" className="gw-btn gw-btn--primary" disabled={chosen.length === 0 || create.isPending} aria-busy={create.isPending} onClick={() => void refine()}>
          Pedir revisión nueva
        </button>
      </div>
      {feedback.length === 0 && (
        <p className="gw-muted gw-wrap">Todavía no hay correcciones. Abre una partida y deja feedback para pedir una revisión nueva con ellas.</p>
      )}
      <ul className="gw-cub__changes">
        {feedback.map((fb) => (
          <li key={fb.id}>
            <label className="gw-cub__source">
              <input
                type="checkbox"
                checked={!excluded.has(fb.id)}
                onChange={(event) =>
                  setExcluded((current) => {
                    const next = new Set(current);
                    if (event.target.checked) next.delete(fb.id);
                    else next.add(fb.id);
                    return next;
                  })
                }
              />
              <span className="gw-wrap">
                {fb.target.type === 'item' && <strong>{fb.target.id} </strong>}
                {feedbackSummary(fb)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

function CompareWithParent({ projectId, revision }: { projectId: string; revision: Revision }) {
  const parentId = revision.based_on_revision_id ?? undefined;
  const parent = useCubicacion(projectId, parentId);
  // A child of the agent incorporates the feedback of its parent; a manual edition, its own.
  const feedback = useCubicacionFeedback(projectId, revision.origin === 'manual' ? revision.id : parentId);
  if (!parentId || !revision.result) return null;
  if (!parent.data?.result || !feedback.data) return null;
  return (
    <ComparePanel
      projectId={projectId}
      parentId={parentId}
      parentNumber={parent.data.revision_number}
      parent={parent.data.result}
      child={revision.result}
      feedback={feedback.data}
    />
  );
}

/** The sheet the editor of planos opens on for an edition: where the revision measured, else the first ready sheet. */
function useEditionSheet(projectId: string, doc: CubicacionRevisionDocument | null | undefined): string | null {
  const pages = usePages(projectId);
  const measured = doc?.evidence.find((evidence) => evidence.page_id && evidence.takeoff_ref) ?? doc?.evidence.find((evidence) => evidence.page_id);
  return measured?.page_id ?? pages.data?.find((page) => page.status === 'ready')?.id ?? null;
}

/** HU-22: «Editar» a completed revision. It creates the manual draft and opens the editor of planos on it. */
function EditButton({ projectId, revision }: { projectId: string; revision: Revision }) {
  const edit = useEditCubicacion(projectId);
  const navigate = useNavigate();
  const sheet = useEditionSheet(projectId, revision.result);
  const [problem, setProblem] = useState<string | null>(null);

  async function start() {
    setProblem(null);
    try {
      const draft = await edit.mutateAsync(revision.id);
      navigate(sheet ? paths.pageEdicion(projectId, sheet, draft.id) : paths.cubicacionRevision(projectId, draft.id));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <>
      <button type="button" className="gw-btn gw-btn--sm" disabled={edit.isPending} aria-busy={edit.isPending} onClick={() => void start()}>
        Editar
      </button>
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}

/** The latest correction of each kind per partida of a draft: what the table shows until the revision is closed. */
function draftCorrections(feedback: readonly ReviewFeedback[]) {
  const quantity = new Map<string, { quantity: number; unit: string }>();
  const scope = new Map<string, string>();
  for (const fb of feedback) {
    if (fb.action === 'edit_quantity') quantity.set(fb.target.id, { quantity: fb.corrected_quantity, unit: fb.corrected_unit });
    if (fb.action === 'edit_scope') scope.set(fb.target.id, fb.corrected_scope);
  }
  return { quantity, scope };
}

/**
 * HU-22: a manual edition still open. Its document is not shown until it is closed (contract 03 §3), so the table is
 * the parent's with the corrections saved on the draft; measured partidas change in the editor of planos.
 */
function DraftView({ projectId, revision, feedback }: { projectId: string; revision: Revision; feedback: readonly ReviewFeedback[] }) {
  const parentId = revision.based_on_revision_id ?? undefined;
  const parent = useCubicacion(projectId, parentId);
  const doc = parent.data?.result ?? null;
  const sheet = useEditionSheet(projectId, doc);
  const close = useCloseCubicacion(projectId, revision.id);
  const [selected, setSelected] = useState<string | null>(null);
  const corrections = draftCorrections(feedback);
  // Clicking the open partida again closes it.
  const toggle = (id: string) => setSelected((current) => (current === id ? null : id));
  const editorHref = sheet ? paths.pageEdicion(projectId, sheet, revision.id) : null;

  return (
    <>
      <section className="gw-card gw-card--pad gw-cub__draft" aria-label="Edición en borrador">
        <p className="gw-wrap">
          Editas a mano la revisión {parent.data?.revision_number ?? 'anterior'} sin volver a llamar al agente. Las partidas medidas se corrigen en el
          plano; las demás, aquí, con un motivo. Al cerrar se recalcula y la revisión {parent.data?.revision_number ?? 'anterior'} no cambia.
        </p>
        {editorHref && (
          <Link className="gw-btn" to={editorHref}>
            Abrir el editor de planos
          </Link>
        )}
        <button type="button" className="gw-btn gw-btn--primary" disabled={close.isPending} aria-busy={close.isPending} onClick={() => close.mutate()}>
          Cerrar revisión
        </button>
        {close.error && (
          <p className="gw-field-error" role="alert">
            {errorMessage(close.error)}
          </p>
        )}
      </section>
      {doc && (
        <div className="gw-cub__work">
          <ItemsTable
            items={doc.items}
            selected={selected}
            onSelect={toggle}
            quantityOf={(entry) => corrections.quantity.get(entry.id) ?? { quantity: entry.quantity, unit: entry.unit }}
            scopeOf={(entry) => corrections.scope.get(entry.id) ?? entry.scope}
            isCorrected={(entry) => corrections.quantity.has(entry.id) || corrections.scope.has(entry.id)}
            detail={(id) => {
              const entry = doc.items.find((candidate) => candidate.id === id);
              if (!entry) return null;
              return (
                <ItemPanel
                  projectId={projectId}
                  revisionId={revision.id}
                  doc={doc}
                  item={entry}
                  feedback={feedback}
                  mode={{ kind: 'draft', editorHref }}
                  onClose={() => setSelected(null)}
                />
              );
            }}
          />
        </div>
      )}
    </>
  );
}

function ItemsTable({
  items,
  selected,
  onSelect,
  quantityOf = (entry) => entry,
  scopeOf = (entry) => entry.scope,
  isCorrected = () => false,
  detail,
}: {
  items: readonly CubicacionItem[];
  selected: string | null;
  onSelect: (id: string) => void;
  /** The open partida's detail, shown as an expanded row right under it. */
  detail?: (id: string) => ReactNode;
  quantityOf?: (item: CubicacionItem) => { quantity: number | null; unit: string | null };
  scopeOf?: (item: CubicacionItem) => string | undefined;
  isCorrected?: (item: CubicacionItem) => boolean;
}) {
  return (
    <div className="gw-card gw-cub__table-card">
      <table className="gw-cub__table" aria-label="Partidas">
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Descripción</th>
            <th scope="col">Alcance</th>
            <th scope="col" className="gw-cub__num">
              Cantidad
            </th>
            <th scope="col">Unidad</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((entry) => {
            const { quantity, unit } = quantityOf(entry);
            return (
              <Fragment key={entry.id}>
              <tr aria-selected={entry.id === selected} className="gw-cub__row" onClick={() => onSelect(entry.id)}>
                <th scope="row">
                  <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Ver la partida ${itemCode(entry)}`}>
                    {itemCode(entry)}
                  </button>
                </th>
                <td className="gw-wrap">{entry.description}</td>
                <td className="gw-wrap gw-muted">{scopeOf(entry) ?? ''}</td>
                <td className="gw-cub__num gw-num">{formatAmount(quantity)}</td>
                <td>{quantity === null ? '' : unitLabel(unit)}</td>
                <td>
                  <span className={`gw-badge ${ITEM_STATUS_TONE[entry.status]}`}>{ITEM_STATUS_LABEL[entry.status]}</span>
                  {isCorrected(entry) && <span className="gw-badge gw-badge--outline">Corregida a mano</span>}
                </td>
              </tr>
              {detail && entry.id === selected && (
                <tr className="gw-cub__detail">
                  <td colSpan={6}>{detail(entry.id)}</td>
                </tr>
              )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A study partida the revision did not deliver, shown as pending in the panel. */
function placeholderItem(row: StudyRow): CubicacionItem {
  return {
    id: row.code,
    source_item_id: row.code,
    description: row.study?.description ?? row.code,
    unit: row.study?.unit ?? null,
    quantity: null,
    status: 'pending',
    evidence_ids: [],
    missing_information: ['Esta revisión no entregó la partida.'],
  };
}

const TRIGGER_LABEL = { auto: 'automática', manual: 'manual' } as const;

/**
 * Publication of the revision into the study (contract 04): its state, the counts by outcome, the rejected partidas
 * with their reason, and the proposals held over a person's review, each opening its partida to adopt it there.
 * A failed or quality-blocked publication can be retried with the same action.
 */
function PublishCard({
  projectId,
  revisionId,
  publication,
  onOpen,
}: {
  projectId: string;
  revisionId: string;
  publication: PublicationOut | null | undefined;
  onOpen: (code: string) => void;
}) {
  const publish = usePublishRevision(projectId, revisionId);
  const retry = publication && publication.status !== 'published';
  const held = publication?.entries.filter((entry) => entry.outcome === 'held_human_revision') ?? [];
  return (
    <section className="gw-card gw-card--pad gw-cub__publish" aria-label="Publicación en el estudio">
      <div className="gw-cub__head">
        <h2>Estudio</h2>
        {publication && (
          <span className={`gw-badge ${PUBLICATION_STATUS_TONE[publication.status]}`} data-testid="publication-status">
            {PUBLICATION_STATUS_LABEL[publication.status]}
          </span>
        )}
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => openCopiloto('estudio')}>
          <Sparkles aria-hidden="true" /> Preguntar sobre el estudio
        </button>
        {(!publication || retry) && (
          <button type="button" className="gw-btn gw-btn--sm" disabled={publish.isPending} aria-busy={publish.isPending} onClick={() => publish.mutate()}>
            {retry ? 'Reintentar la publicación' : 'Publicar en el estudio'}
          </button>
        )}
      </div>
      {publication ? (
        <>
          <p className="gw-muted gw-wrap">
            Corrida {publication.revision_number} · publicación {TRIGGER_LABEL[publication.trigger]}
            {publication.attempts > 1 ? ` · ${publication.attempts} intentos` : ''}
          </p>
          {publication.status === 'failed' && (
            <p className="gw-alert gw-wrap" role="alert">
              La publicación falló y no escribió ninguna partida. Puedes reintentarla.
            </p>
          )}
          {publication.status === 'blocked_quality' && (
            <p className="gw-alert gw-alert--warning gw-wrap" role="alert">
              El resultado no pasó el control de calidad del contrato: no se escribió ninguna partida.
            </p>
          )}
          <ul className="gw-cub__counts" aria-label="Resultado de la publicación">
            {publicationCounts(publication.counts).map((row) => (
              <li key={row.key}>
                {row.label} <span className="gw-num">{row.count}</span>
              </li>
            ))}
          </ul>
          {publication.rejected.length > 0 && (
            <details className="gw-cub__plan">
              <summary>Rechazadas ({publication.rejected.length})</summary>
              <ul className="gw-cub__bullets" aria-label="Partidas rechazadas">
                {publication.rejected.map((entry, index) => (
                  <li key={`${entry.code}-${index}`} className="gw-wrap">
                    <strong>{entry.code}</strong> · {rejectionLabel(entry.reason)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {held.length > 0 && (
            <details className="gw-cub__plan" open>
              <summary>Retenidas por una revisión profesional ({held.length})</summary>
              <ul className="gw-list gw-list--dense" aria-label="Propuestas retenidas">
                {held.map((entry) => (
                  <li key={entry.code} className="gw-list__row">
                    <span className="gw-list__title">{entry.code}</span>
                    {entry.adopted_version !== null ? (
                      <span className="gw-muted">
                        Adoptada en la versión {entry.adopted_version}
                        {entry.adopted_by ? ` por ${entry.adopted_by}` : ''}
                      </span>
                    ) : (
                      <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Revisar y adoptar ${entry.code}`} onClick={() => onOpen(entry.code)}>
                        Revisar y adoptar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="gw-muted gw-wrap">Las cantidades de esta revisión entran al estudio como propuestas pendientes de aprobación.</p>
      )}
      {publish.error && (
        <p className="gw-field-error" role="alert">
          {publicationErrorMessage(publish.error)}
        </p>
      )}
    </section>
  );
}

/** G07: the result by chapter with filters, and the traceability and decisions of the partida that is open. */
function StudyWork({
  projectId,
  revision,
  doc,
  feedback,
  mode,
}: {
  projectId: string;
  revision: Revision;
  doc: CubicacionRevisionDocument;
  feedback: readonly ReviewFeedback[];
  mode: { kind: 'review' } | { kind: 'read' };
}) {
  const study = useStudyItems(projectId);
  const publication = useStudyPublication(projectId, revision.id);
  const [selected, setSelected] = useState<string | null>(null);
  const [filters, setFilters] = useState<StudyFilters>(NO_FILTERS);
  const hasStudy = (study.data?.length ?? 0) > 0;
  const groups = joinStudy(doc.items, study.data);
  // Clicking the open partida again closes it.
  const toggle = (code: string) => setSelected((current) => (current === code ? null : code));

  // The table waits for the study, so its chapters do not reshuffle under the person's pointer.
  if (study.isPending) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando el estudio">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '40%' }} />
      </div>
    );
  }

  return (
    <>
      <CoverageSummary groups={groups} />
      {hasStudy && <PublishCard projectId={projectId} revisionId={revision.id} publication={publication.data} onOpen={setSelected} />}
      {study.error && (
        <ErrorAlert onRetry={() => void study.refetch()} small>
          {studyErrorMessage(study.error)}
        </ErrorAlert>
      )}
      <StudyFiltersBar filters={filters} hasStudy={hasStudy} onChange={setFilters} />
      <div className="gw-cub__work">
        <FilteredStudy groups={groups} filters={filters}>
          {(shown) => (
            <StudyTable
              groups={shown}
              selected={selected}
              onSelect={toggle}
              hasStudy={hasStudy}
              detail={(code) => {
                const row = groups.flatMap((group) => group.rows).find((candidate) => candidate.code === code);
                if (!row) return null;
                return (
                  <ItemPanel
                    projectId={projectId}
                    revisionId={revision.id}
                    doc={doc}
                    item={row.item ?? placeholderItem(row)}
                    feedback={feedback}
                    mode={row.item ? mode : { kind: 'read' }}
                    onClose={() => setSelected(null)}
                    study={hasStudy ? row.study : undefined}
                    publication={publication.data}
                  />
                );
              }}
            />
          )}
        </FilteredStudy>
      </div>
      {/* Only an agent revision can be approved as a whole; a manual edition is read-only here. */}
      {hasStudy && mode.kind === 'review' && (
        <ApproveRevision
          projectId={projectId}
          pending={groups
            .flatMap((group) => group.rows)
            .flatMap((entry) => (entry.item && entry.study && entry.study.review.approval === 'pendiente' ? [entry.study] : []))}
        />
      )}
    </>
  );
}

/**
 * The frozen manifest the revision used (contract 03 v1.2): its number, a short hash, and the partial scope a person
 * decided, with who and why. It does not change if the antecedents change later.
 */
function FrozenManifestNote({ manifest }: { manifest: RevisionManifest }) {
  const partial = manifest.partial_scope;
  return (
    <section className="gw-cub__manifest" aria-label="Manifiesto de antecedentes">
      <span>
        Antecedentes: manifiesto n.º {manifest.number} ·{' '}
        <code title={manifest.sha256} data-testid="manifest-sha">
          {shortSha(manifest.sha256)}
        </code>
      </span>
      {partial.length === 0 ? (
        <span className="gw-badge gw-badge--outline">Alcance completo</span>
      ) : (
        <>
          <span className="gw-badge gw-badge--warning">Alcance parcial</span>
          <details className="gw-cub__plan">
            <summary>
              {plural(partial.length, 'documento quedó fuera', 'documentos quedaron fuera')}
              {manifest.decided_by ? ` · decidió ${manifest.decided_by}` : ''}
            </summary>
            <ul className="gw-cub__bullets" aria-label="Fuera del alcance">
              {partial.map((entry) => (
                <li key={entry.document_id} className="gw-wrap">
                  <strong title={entry.path}>{entry.path.split('/').pop() ?? entry.path}</strong> · {DOC_STATE_LABEL[entry.state] ?? entry.state} · {entry.reason}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}

/** One revision: its state while it runs or when it fails, and its partidas when it is complete (HU-19 to HU-22). */
export function RevisionView({ projectId, revisionId }: { projectId: string; revisionId: string }) {
  const query = useCubicacion(projectId, revisionId);
  const revision = query.data;
  const feedback = useCubicacionFeedback(projectId, revision?.status === 'completed' || revision?.status === 'draft' ? revisionId : undefined);

  useEffect(() => {
    if (revision?.status === 'failed') console.error('cubicacion failed', revision.error.code, revision.error.message);
  }, [revision?.status, revision?.error]);

  if (query.error) {
    return (
      <ErrorAlert onRetry={() => void query.refetch()} small>{errorMessage(query.error)}</ErrorAlert>
    );
  }
  if (!revision) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando la revisión">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '40%' }} />
      </div>
    );
  }

  const doc = revision.result;

  return (
    <div className="gw-cub__main">
      <header className="gw-cub__head">
        <h2>Revisión {revision.revision_number}</h2>
        <span className={`gw-badge ${REVISION_STATUS_TONE[revision.status]}`} data-testid="revision-status">
          {REVISION_STATUS_LABEL[revision.status]}
        </span>
        {revision.origin === 'manual' && <span className="gw-badge gw-badge--outline">Editada a mano</span>}
        {doc?.item_list_origin === 'proposed' && <span className="gw-badge gw-badge--outline">Partidas propuestas</span>}
        {(revision.status === 'completed' || revision.status === 'draft') && (
          <button type="button" className="gw-btn gw-btn--sm" onClick={() => openCopiloto('cubicacion')}>
            <Sparkles aria-hidden="true" /> Preguntar al copiloto
          </button>
        )}
        {revision.status === 'completed' && <EditButton projectId={projectId} revision={revision} />}
      </header>
      {revision.input?.manifest && <FrozenManifestNote manifest={revision.input.manifest} />}

      {isRunning(revision.status) && (
        <div className="gw-alert gw-alert--info" role="status">
          <span className="gw-spinner" aria-hidden="true" />
          <span>El agente está cubicando. Puedes cerrar el navegador: al volver la encontrarás completa o fallida.</span>
        </div>
      )}
      {revision.status === 'failed' && (
        <div className="gw-alert" role="alert">
          <span>{failureText(revision.error)}</span>
          <Link className="gw-btn gw-btn--sm" to={paths.cubicacionNueva(projectId)}>
            Pedir otra
          </Link>
        </div>
      )}
      {revision.status === 'draft' && <DraftView projectId={projectId} revision={revision} feedback={feedback.data ?? []} />}

      {doc && revision.status === 'completed' && (
        <>
          <AgentNotes doc={doc} />
          <CompareWithParent projectId={projectId} revision={revision} />
          {feedback.data && <RefineCard projectId={projectId} revision={revision} feedback={feedback.data} />}
          <StudyWork
            projectId={projectId}
            revision={revision}
            doc={doc}
            feedback={feedback.data ?? []}
            // A manual edition does not ask the agent for a child: its corrections were applied when it closed.
            mode={revision.input ? { kind: 'review' } : { kind: 'read' }}
          />
        </>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { isRunning, type CreateRevisionInput, type CubicacionItem, type CubicacionRevisionDocument, type Revision, type ReviewFeedback } from '../api/cubicacion';
import { usePages } from '../api/queries';
import { paths } from '../app/paths';
import { ComparePanel } from './ComparePanel';
import { failureText, formatAmount, ITEM_STATUS_LABEL, ITEM_STATUS_TONE, itemCode, REVISION_STATUS_LABEL, REVISION_STATUS_TONE, feedbackSummary, unitLabel } from './format';
import { ItemPanel } from './ItemPanel';
import { useCloseCubicacion, useCreateCubicacion, useCubicacion, useCubicacionFeedback, useEditCubicacion } from './queries';

/** HU-21: ask for a child revision that incorporates the chosen corrections. */
function RefineCard({ projectId, revision, feedback }: { projectId: string; revision: Revision; feedback: readonly ReviewFeedback[] }) {
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  if (feedback.length === 0 || !revision.input) return null;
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
  const item = doc && selected ? doc.items.find((candidate) => candidate.id === selected) : undefined;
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
        <div className={item ? 'gw-cub__work has-panel' : 'gw-cub__work'}>
          <ItemsTable
            items={doc.items}
            selected={selected}
            onSelect={setSelected}
            quantityOf={(entry) => corrections.quantity.get(entry.id) ?? { quantity: entry.quantity, unit: entry.unit }}
            scopeOf={(entry) => corrections.scope.get(entry.id) ?? entry.scope}
            isCorrected={(entry) => corrections.quantity.has(entry.id) || corrections.scope.has(entry.id)}
          />
          {item && (
            <ItemPanel
              projectId={projectId}
              revisionId={revision.id}
              doc={doc}
              item={item}
              feedback={feedback}
              mode={{ kind: 'draft', editorHref }}
              onClose={() => setSelected(null)}
            />
          )}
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
}: {
  items: readonly CubicacionItem[];
  selected: string | null;
  onSelect: (id: string) => void;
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
              <tr key={entry.id} aria-selected={entry.id === selected}>
                <th scope="row">
                  <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Ver la partida ${itemCode(entry)}`} onClick={() => onSelect(entry.id)}>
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
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One revision: its state while it runs or when it fails, and its partidas when it is complete (HU-19 to HU-22). */
export function RevisionView({ projectId, revisionId }: { projectId: string; revisionId: string }) {
  const query = useCubicacion(projectId, revisionId);
  const revision = query.data;
  const feedback = useCubicacionFeedback(projectId, revision?.status === 'completed' || revision?.status === 'draft' ? revisionId : undefined);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (revision?.status === 'failed') console.error('cubicacion failed', revision.error.code, revision.error.message);
  }, [revision?.status, revision?.error]);

  if (query.error) {
    return (
      <div className="gw-alert" role="alert">
        <span>{errorMessage(query.error)}</span>
        <button type="button" className="gw-btn gw-btn--sm" onClick={() => void query.refetch()}>
          Reintentar
        </button>
      </div>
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
  const item = doc && selected ? doc.items.find((candidate) => candidate.id === selected) : undefined;

  return (
    <div className="gw-cub__main">
      <header className="gw-cub__head">
        <h2>Revisión {revision.revision_number}</h2>
        <span className={`gw-badge ${REVISION_STATUS_TONE[revision.status]}`} data-testid="revision-status">
          {REVISION_STATUS_LABEL[revision.status]}
        </span>
        {revision.origin === 'manual' && <span className="gw-badge gw-badge--outline">Editada a mano</span>}
        {doc?.item_list_origin === 'proposed' && <span className="gw-badge gw-badge--outline">Partidas propuestas</span>}
        {revision.status === 'completed' && <EditButton projectId={projectId} revision={revision} />}
      </header>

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

      {doc && (
        <>
          <ul className="gw-cub__counts" aria-label="Partidas por status">
            {(Object.keys(ITEM_STATUS_LABEL) as (keyof typeof ITEM_STATUS_LABEL)[]).map((status) => (
              <li key={status}>
                <span className={`gw-badge ${ITEM_STATUS_TONE[status]}`}>{ITEM_STATUS_LABEL[status]}</span> <span className="gw-num">{doc.items.filter((entry) => entry.status === status).length}</span>
              </li>
            ))}
          </ul>
          <CompareWithParent projectId={projectId} revision={revision} />
          {revision.status === 'completed' && feedback.data && <RefineCard projectId={projectId} revision={revision} feedback={feedback.data} />}
          <div className={item ? 'gw-cub__work has-panel' : 'gw-cub__work'}>
            <ItemsTable items={doc.items} selected={selected} onSelect={setSelected} />
            {item && (
              <ItemPanel
                projectId={projectId}
                revisionId={revision.id}
                doc={doc}
                item={item}
                feedback={feedback.data ?? []}
                // A manual edition does not ask the agent for a child: its corrections were applied when it closed.
                mode={revision.status === 'completed' && revision.input ? { kind: 'review' } : { kind: 'read' }}
                onClose={() => setSelected(null)}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

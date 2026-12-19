import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { isRunning, type CreateRevisionInput, type Revision, type ReviewFeedback } from '../api/cubicacion';
import { paths } from '../app/paths';
import { ComparePanel } from './ComparePanel';
import { failureText, formatAmount, ITEM_STATUS_LABEL, ITEM_STATUS_TONE, itemCode, REVISION_STATUS_LABEL, REVISION_STATUS_TONE, feedbackSummary, unitLabel } from './format';
import { ItemPanel } from './ItemPanel';
import { useCreateCubicacion, useCubicacion, useCubicacionFeedback } from './queries';

/** HU-21: ask for a child revision that incorporates the chosen corrections. */
function RefineCard({ projectId, revision, feedback }: { projectId: string; revision: Revision; feedback: readonly ReviewFeedback[] }) {
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  if (feedback.length === 0) return null;
  const chosen = feedback.filter((fb) => !excluded.has(fb.id));

  async function refine() {
    setProblem(null);
    const input: CreateRevisionInput = {
      sources: revision.input.sources,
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
  const feedback = useCubicacionFeedback(projectId, parentId);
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

/** One revision: its state while it runs or when it fails, and its partidas when it is complete (HU-19 to HU-21). */
export function RevisionView({ projectId, revisionId }: { projectId: string; revisionId: string }) {
  const query = useCubicacion(projectId, revisionId);
  const revision = query.data;
  const feedback = useCubicacionFeedback(projectId, revision?.status === 'completed' ? revisionId : undefined);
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
      {revision.status === 'draft' && !doc && <p className="gw-muted">Edición a mano sin resultado todavía.</p>}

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
                  {doc.items.map((entry) => (
                    <tr key={entry.id} aria-selected={entry.id === selected}>
                      <th scope="row">
                        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" aria-label={`Ver la partida ${itemCode(entry)}`} onClick={() => setSelected(entry.id)}>
                          {itemCode(entry)}
                        </button>
                      </th>
                      <td className="gw-wrap">{entry.description}</td>
                      <td className="gw-wrap gw-muted">{entry.scope ?? ''}</td>
                      <td className="gw-cub__num gw-num">{formatAmount(entry.quantity)}</td>
                      <td>{entry.quantity === null ? '' : unitLabel(entry.unit)}</td>
                      <td>
                        <span className={`gw-badge ${ITEM_STATUS_TONE[entry.status]}`}>{ITEM_STATUS_LABEL[entry.status]}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {item && (
              <ItemPanel
                projectId={projectId}
                revisionId={revision.id}
                doc={doc}
                item={item}
                feedback={feedback.data ?? []}
                canReview={revision.status === 'completed'}
                onClose={() => setSelected(null)}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

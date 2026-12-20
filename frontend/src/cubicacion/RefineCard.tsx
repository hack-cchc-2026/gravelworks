import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import type { CreateRevisionInput, Revision, ReviewFeedback } from '../api/cubicacion';
import { paths } from '../app/paths';
import { feedbackSummary } from './format';
import { correctionGroup, feedbackStates } from './feedbackState';
import { useChildRevisions, useCreateCubicacion } from './queries';

/** The corrections of a revision, grouped by partida, and the step that sends them in a new revision. */
export function RefineCard({ projectId, revision, feedback }: { projectId: string; revision: Revision; feedback: readonly ReviewFeedback[] }) {
  const states = feedbackStates(useChildRevisions(projectId, revision.id), feedback);
  const pending = feedback.filter((fb) => !states.get(fb.id)?.sent);
  const sent = feedback.filter((fb) => states.get(fb.id)?.sent);
  const [sending, setSending] = useState(false);
  if (!revision.input) return null;

  return (
    <section className="gw-card gw-card--pad gw-cub__refine" aria-label="Correcciones de la revisión">
      <div className="gw-cub__head">
        <h2>Correcciones pendientes ({pending.length})</h2>
        <button type="button" className="gw-btn gw-btn--primary" disabled={pending.length === 0} onClick={() => setSending(true)}>
          Revisar y enviar
        </button>
      </div>
      {pending.length === 0 ? (
        <p className="gw-muted gw-wrap">No hay correcciones pendientes. Abre una partida, deja tu corrección y vuelve aquí para enviarla en una revisión nueva.</p>
      ) : (
        <CorrectionGroups revision={revision} feedback={pending} />
      )}
      {sent.length > 0 && (
        <details className="gw-cub__sent">
          <summary>
            Ya enviadas <span className="gw-muted">({sent.length})</span>
          </summary>
          <CorrectionGroups revision={revision} feedback={sent} />
        </details>
      )}
      {sending && <SendRevisionDialog projectId={projectId} revision={revision} pending={pending} onClose={() => setSending(false)} />}
    </section>
  );
}

/** One line per partida, plegable, with its corrections inside. */
function CorrectionGroups({ revision, feedback }: { revision: Revision; feedback: readonly ReviewFeedback[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, ReviewFeedback[]>();
    for (const fb of feedback) map.set(correctionGroup(fb), [...(map.get(correctionGroup(fb)) ?? []), fb]);
    return [...map.entries()];
  }, [feedback]);
  const items = revision.status === 'completed' ? revision.result.items : [];
  return (
    <ul className="gw-cub__groups">
      {groups.map(([code, list]) => {
        const item = items.find((candidate) => candidate.id === code);
        return (
          <li key={code}>
            <details className="gw-cub__group">
              <summary>
                {code === 'general' ? 'Generales' : `${code} · ${item ? item.description : ''}`}
                <span className="gw-muted"> · {list.length} {list.length === 1 ? 'corrección' : 'correcciones'}</span>
              </summary>
              <ul className="gw-cub__bullets">
                {list.map((fb) => (
                  <li key={fb.id} className="gw-wrap">
                    {feedbackSummary(fb)}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

/** Sending is a deliberate step: check what goes, then confirm that it creates a new revision that runs the model. */
function SendRevisionDialog({ projectId, revision, pending, onClose }: { projectId: string; revision: Revision; pending: readonly ReviewFeedback[]; onClose: () => void }) {
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const [step, setStep] = useState<'choose' | 'confirm'>('choose');
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(pending.map((fb) => fb.id)));
  const [understood, setUnderstood] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const selected = pending.filter((fb) => chosen.has(fb.id));
  const items = new Set(selected.map(correctionGroup).filter((code) => code !== 'general')).size;

  async function send() {
    if (!revision.input) return;
    setProblem(null);
    const input: CreateRevisionInput = {
      sources: revision.input.sources,
      ...(revision.input.document_ids?.length ? { document_ids: revision.input.document_ids } : {}),
      ...(revision.input.scope ? { scope: revision.input.scope } : {}),
      based_on_revision_id: revision.id,
      feedback_ids: selected.map((fb) => fb.id),
    };
    try {
      const child = await create.mutateAsync(input);
      navigate(paths.cubicacionRevision(projectId, child.id));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <div className="gw-dialog-backdrop">
      <div className="gw-dialog gw-cub__send" role="dialog" aria-modal="true" aria-labelledby="send-revision-title">
        <div className="gw-dialog__head">
          <h2 id="send-revision-title">{step === 'choose' ? 'Elige qué enviar' : 'Confirmar el envío'}</h2>
        </div>
        <div className="gw-dialog__body">
          {step === 'choose' ? (
            <>
              <p className="gw-muted gw-wrap">Desmarca lo que no quieres enviar todavía. Quedará pendiente para la próxima revisión.</p>
              <ul className="gw-cub__groups" aria-label="Correcciones a enviar">
                {pending.map((fb) => (
                  <li key={fb.id}>
                    <label className="gw-cub__source">
                      <input
                        type="checkbox"
                        checked={chosen.has(fb.id)}
                        onChange={(event) =>
                          setChosen((current) => {
                            const next = new Set(current);
                            if (event.target.checked) next.add(fb.id);
                            else next.delete(fb.id);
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
            </>
          ) : (
            <>
              <p className="gw-wrap">
                Se crea una revisión nueva a partir de la {revision.revision_number}, con {selected.length} {selected.length === 1 ? 'corrección' : 'correcciones'} en {items}{' '}
                {items === 1 ? 'partida' : 'partidas'}. El agente vuelve a calcular con el modelo, lo que tarda varios minutos y tiene costo.
              </p>
              <label className="gw-cub__source">
                <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
                <span className="gw-wrap">Entiendo que estas correcciones quedan enviadas y que se crea una revisión nueva.</span>
              </label>
              {problem && (
                <p className="gw-field-error" role="alert">
                  {problem}
                </p>
              )}
            </>
          )}
        </div>
        <div className="gw-dialog__foot">
          {step === 'choose' ? (
            <>
              <button type="button" className="gw-btn" onClick={onClose}>
                Cancelar
              </button>
              <button type="button" className="gw-btn gw-btn--primary" disabled={selected.length === 0} onClick={() => setStep('confirm')}>
                Continuar ({selected.length})
              </button>
            </>
          ) : (
            <>
              <button type="button" className="gw-btn" onClick={() => setStep('choose')} disabled={create.isPending}>
                Atrás
              </button>
              <button type="button" className="gw-btn gw-btn--primary" disabled={!understood || create.isPending} aria-busy={create.isPending} onClick={() => void send()}>
                Enviar revisión
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

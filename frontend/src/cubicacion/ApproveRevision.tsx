import { useId, useState } from 'react';
import { decimalToNumber, type ItemOut } from '../api/estudio';
import { studyErrorMessage, saveReviewer, savedReviewer } from './studyFormat';
import { useStudyDecision } from './queries';

/**
 * Approves, in one action, the partidas of this revision that wait for a professional approval in the study. Each
 * one is a decision on its current version (contract 04), so a change made meanwhile by someone else stops that
 * partida, which is reported, and the rest still go through. Only partidas with a quantity can be approved.
 */
export function ApproveRevision({ projectId, pending }: { projectId: string; pending: readonly ItemOut[] }) {
  const ids = { reviewer: useId(), reason: useId() };
  const decide = useStudyDecision(projectId);
  const [reviewer, setReviewer] = useState(savedReviewer);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const approvable = pending.filter((item) => decimalToNumber(item.review.quantity) !== null);

  async function approveAll() {
    const who = reviewer.trim();
    const why = reason.trim();
    if (!who || !why) {
      setProblem(!who ? 'Escribe quién aprueba.' : 'Escribe el motivo de la aprobación.');
      setNotice(null);
      return;
    }
    setProblem(null);
    setNotice(null);
    saveReviewer(who);
    setRunning(true);
    let done = 0;
    const failed: string[] = [];
    let lastError: unknown = null;
    for (const item of approvable) {
      try {
        await decide.mutateAsync({ itemId: item.id, decision: { version: item.review.version, reviewer: who, reason: why, approval: 'aprobado' } });
        done += 1;
      } catch (error) {
        failed.push(item.code);
        lastError = error;
      }
    }
    setRunning(false);
    if (done > 0) setReason('');
    if (failed.length > 0) {
      setProblem(`No se aprobaron ${failed.length} partidas (${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ' y más' : ''}): ${studyErrorMessage(lastError)}`);
    }
    setNotice(`${done} ${done === 1 ? 'partida aprobada' : 'partidas aprobadas'} en el estudio.`);
  }

  return (
    <section className="gw-card gw-card--pad gw-cub__approve" aria-label="Aprobar la revisión">
      <div className="gw-cub__head">
        <h2>Aprobar la revisión</h2>
        <span className="gw-muted">
          {approvable.length === 0 ? 'No hay partidas pendientes de aprobación' : `${approvable.length} pendientes de aprobación`}
        </span>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.reviewer}>Revisor</label>
        <input id={ids.reviewer} className="gw-input" value={reviewer} autoComplete="name" onChange={(event) => setReviewer(event.target.value)} />
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.reason}>Motivo</label>
        <textarea id={ids.reason} className="gw-textarea" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
      <button
        type="button"
        className="gw-btn gw-btn--primary"
        disabled={running || approvable.length === 0}
        aria-busy={running}
        onClick={() => void approveAll()}
      >
        Aprobar {approvable.length} {approvable.length === 1 ? 'partida' : 'partidas'}
      </button>
      {notice && <p className="gw-muted gw-wrap" role="status">{notice}</p>}
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}

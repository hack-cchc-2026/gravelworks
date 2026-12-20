import { useId, useState } from 'react';
import { decimalToNumber, type ItemDecision, type ItemOut, type PublicationOut, type StudyApproval, type StudyInclusion } from '../api/estudio';
import { Modal } from '../gestion/Modal';
import { formatAmount, unitLabel } from './format';
import { useAdoptProposal, useStudyDecision } from './queries';
import { APPROVAL_LABEL, APPROVAL_TONE, INCLUSION_LABEL, INCLUSION_TONE, METHOD_LABEL, REQUEST_INFO_PREFIX, savedReviewer, saveReviewer, studyErrorMessage, publicationErrorMessage } from './studyFormat';

type Choice = { label: string; approval?: StudyApproval; inclusion?: StudyInclusion; requestInfo?: boolean };

const APPROVAL_CHOICES: Choice[] = [
  { label: 'Aprobar', approval: 'aprobado' },
  { label: 'Devolver', approval: 'devuelto' },
  { label: 'Pedir información', approval: 'devuelto', requestInfo: true },
];

const INCLUSION_CHOICES: Choice[] = [
  { label: 'Incluir', inclusion: 'incluido' },
  { label: 'Excluir', inclusion: 'excluido' },
];

/**
 * The professional decisions of the study on one partida (contract 04): approval and inclusion, separate, always on
 * the version the person sees. If someone else changed the partida meanwhile (409 `study_revision_changed`) the study
 * is asked again and the person decides on the current version; what they typed stays.
 */
export function DecisionPanel({ projectId, study, publication }: { projectId: string; study: ItemOut | null; publication?: PublicationOut | null }) {
  const ids = { reviewer: useId(), reason: useId() };
  const decide = useStudyDecision(projectId);
  const adopt = useAdoptProposal(projectId, publication?.revision_id);
  const [reviewer, setReviewer] = useState(savedReviewer);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  if (!study) {
    return (
      <section className="gw-cub__block" aria-label="Decisiones del estudio">
        <h3>Decisiones del estudio</h3>
        <p className="gw-muted gw-wrap">Esta partida no está en el itemizado del estudio: no se puede aprobar ni incluir.</p>
      </section>
    );
  }

  const { review } = study;
  const quantity = decimalToNumber(review.quantity);
  const held = publication?.entries.find((entry) => entry.item_id === study.id && entry.outcome === 'held_human_revision' && entry.adopted_version === null);
  const busy = decide.isPending || adopt.isPending;

  function validate(): { reviewer: string; reason: string } | null {
    const who = reviewer.trim();
    const why = reason.trim();
    if (!who || !why) {
      setProblem(!who ? 'Escribe quién revisa.' : 'Escribe el motivo de la decisión.');
      setNotice(null);
      return null;
    }
    return { reviewer: who, reason: why };
  }

  async function submit(choice: Choice) {
    const valid = validate();
    if (!valid || !study) return;
    const decision: ItemDecision = {
      version: study.review.version,
      reviewer: valid.reviewer,
      reason: choice.requestInfo ? `${REQUEST_INFO_PREFIX}${valid.reason}` : valid.reason,
      ...(choice.approval ? { approval: choice.approval } : {}),
      ...(choice.inclusion ? { inclusion: choice.inclusion } : {}),
    };
    setProblem(null);
    saveReviewer(valid.reviewer);
    try {
      const out = await decide.mutateAsync({ itemId: study.id, decision });
      setReason('');
      setOpen(false);
      setNotice(`Guardado en la versión ${out.review.version} de la partida.`);
    } catch (error) {
      setNotice(null);
      setProblem(studyErrorMessage(error));
    }
  }

  async function adoptProposal() {
    const valid = validate();
    if (!valid || !study || !publication || !held) return;
    setProblem(null);
    saveReviewer(valid.reviewer);
    try {
      const out = await adopt.mutateAsync({ publicationId: publication.id, code: held.code, input: { version: study.review.version, ...valid } });
      setReason('');
      setOpen(false);
      setNotice(`Propuesta adoptada en la versión ${out.review.version}; las decisiones quedan pendientes.`);
    } catch (error) {
      setNotice(null);
      setProblem(publicationErrorMessage(error));
    }
  }

  function openDialog() {
    setProblem(null);
    setNotice(null);
    setOpen(true);
  }

  function close() {
    setProblem(null);
    setOpen(false);
  }

  const decided = review.approval !== 'pendiente' || review.inclusion !== 'pendiente';

  return (
    <section className="gw-cub__block gw-cub__decision" aria-label="Decisiones del estudio">
      <h3>Decisiones del estudio</h3>
      <p className="gw-muted gw-wrap" data-testid="study-version">
        Versión {review.version} · {METHOD_LABEL[review.method]}
        {review.reviewer ? ` · ${review.reviewer}` : ''} · cantidad en el estudio {quantity === null ? 'pendiente' : `${formatAmount(quantity)} ${unitLabel(study.unit)}`}
      </p>
      <div className="gw-cub__figure">
        <span className={`gw-badge ${APPROVAL_TONE[review.approval]}`}>{APPROVAL_LABEL[review.approval]}</span>
        <span className={`gw-badge ${INCLUSION_TONE[review.inclusion]}`}>{INCLUSION_LABEL[review.inclusion]}</span>
      </div>
      {review.approval === 'devuelto' && review.reason.startsWith(REQUEST_INFO_PREFIX) && <p className="gw-wrap">{review.reason}</p>}
      {held && (
        <p className="gw-alert gw-alert--warning gw-wrap" role="note">
          Hay una propuesta nueva del agente retenida porque la partida ya tenía una revisión profesional.
        </p>
      )}
      <button type="button" className="gw-btn gw-btn--sm gw-cub__dialog-open" aria-haspopup="dialog" onClick={openDialog}>
        {decided ? 'Cambiar decisión' : 'Decidir'}
      </button>
      {quantity === null && <p className="gw-muted gw-wrap">Sin cantidad en el estudio todavía: se puede decidir la inclusión, no aprobar.</p>}
      {open && (
        <Modal
          title="Decisiones del estudio"
          onClose={close}
          foot={
            <button type="button" className="gw-btn gw-btn--text" onClick={close}>
              Cancelar
            </button>
          }
        >
          <div className="gw-cub__dialog-form gw-cub__decision">
            <div className="gw-field">
              <label className="gw-label" htmlFor={ids.reviewer}>
                Revisor
              </label>
              <input id={ids.reviewer} className="gw-input" value={reviewer} autoComplete="name" onChange={(event) => setReviewer(event.target.value)} />
            </div>
            <div className="gw-field">
              <label className="gw-label" htmlFor={ids.reason}>
                Motivo
              </label>
              <textarea id={ids.reason} className="gw-textarea" value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <div className="gw-cub__actions" role="group" aria-label="Aprobación profesional">
              {APPROVAL_CHOICES.map((choice) => (
                <button
                  key={choice.label}
                  type="button"
                  className="gw-btn gw-btn--sm"
                  disabled={busy || (choice.approval === 'aprobado' && quantity === null)}
                  title={choice.approval === 'aprobado' && quantity === null ? 'Sin cantidad en el estudio no se puede aprobar' : undefined}
                  onClick={() => void submit(choice)}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <div className="gw-cub__actions" role="group" aria-label="Inclusión en la oferta">
              {INCLUSION_CHOICES.map((choice) => (
                <button key={choice.label} type="button" className="gw-btn gw-btn--sm" disabled={busy} onClick={() => void submit(choice)}>
                  {choice.label}
                </button>
              ))}
              {held && (
                <button type="button" className="gw-btn gw-btn--sm" disabled={busy} onClick={() => void adoptProposal()}>
                  Adoptar la propuesta
                </button>
              )}
            </div>
            {problem && (
              <p className="gw-field-error" role="alert">
                {problem}
              </p>
            )}
          </div>
        </Modal>
      )}
      {notice && (
        <p className="gw-muted" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}

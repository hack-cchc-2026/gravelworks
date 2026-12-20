import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, errorMessage } from '../api';
import type { CreateRevisionInput, LiveManifest } from '../api/cubicacion';
import { paths } from '../app/paths';
import { ErrorAlert } from '../ui/ErrorAlert';
import { ManifestList, ManifestStatus } from './ManifestList';
import { needsDecision, plural, readableDocs } from './manifestFormat';
import { PlanEntryList } from './PlanEntryList';
import { useCreateCubicacion, useManifest, usePackagePlan } from './queries';
import { savedReviewer, saveReviewer } from './studyFormat';

/**
 * HU-19. With a backend 1.2 and antecedents of the study (CUB-03), the live manifest decides what goes in: the server
 * derives the sources from it, and a partial scope is only sent when the person chooses it. Otherwise (plans uploaded
 * on their own, or a backend before 1.2) the client-side plan of CUB-01 applies.
 */
export function SourcePicker({ projectId }: { projectId: string }) {
  const manifest = useManifest(projectId);
  if (manifest.isPending) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando los antecedentes">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '50%' }} />
      </div>
    );
  }
  if (manifest.data && manifest.data.state !== 'empty') return <ManifestPicker projectId={projectId} manifest={manifest.data} />;
  return <PlanPicker projectId={projectId} />;
}

/**
 * Asks for a revision on the live manifest. While something is being prepared it cannot be asked (the server would
 * refuse it with 409 `manifest_preparing`); with documents that cannot be read, the person either waits, retries them,
 * or explicitly chooses to leave them out, with a reason and who decides (`accept_partial` + `decided_by`).
 */
function ManifestPicker({ projectId, manifest }: { projectId: string; manifest: LiveManifest }) {
  const create = useCreateCubicacion(projectId);
  const { itemCount } = usePackagePlan(projectId);
  const navigate = useNavigate();
  const ids = { scope: useId(), reason: useId(), who: useId() };
  const [scope, setScope] = useState('');
  const [partial, setPartial] = useState(false);
  const [reason, setReason] = useState('');
  const [decidedBy, setDecidedBy] = useState(savedReviewer);
  const [problem, setProblem] = useState<string | null>(null);

  const readable = readableDocs(manifest);
  const blocked = manifest.documents.filter(needsDecision);
  const preparing = manifest.state === 'preparing';
  const needsScope = blocked.length > 0;
  const partialReady = !needsScope || (partial && reason.trim() !== '' && decidedBy.trim() !== '');
  const canAsk = !preparing && readable.length > 0 && partialReady && !create.isPending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (preparing) return setProblem('Espera a que terminen de prepararse los antecedentes.');
    if (needsScope && !partial) return setProblem('Decide si cubicar sin los documentos que no se pueden leer.');
    if (needsScope && (!reason.trim() || !decidedBy.trim())) return setProblem(!reason.trim() ? 'Escribe el motivo del alcance parcial.' : 'Escribe quién decide el alcance parcial.');
    setProblem(null);
    // No sources nor document_ids: the server derives them from the manifest it freezes now.
    const input: CreateRevisionInput = {
      ...(scope.trim() ? { scope: scope.trim() } : {}),
      ...(needsScope ? { accept_partial: blocked.map((doc) => ({ document_id: doc.document_id, reason: reason.trim() })), decided_by: decidedBy.trim() } : {}),
    };
    if (needsScope) saveReviewer(decidedBy.trim());
    try {
      const revision = await create.mutateAsync(input);
      navigate(paths.cubicacionRevision(projectId, revision.id));
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === 'partial_scope_required') setPartial(false);
      setProblem(errorMessage(failure));
    }
  }

  const ready = manifest.documents.filter((doc) => doc.state === 'ready');
  const others = manifest.documents.filter((doc) => doc.state !== 'ready' && !needsDecision(doc));

  return (
    <form className="gw-card gw-card--pad gw-cub__form" onSubmit={submit} aria-label="Nueva cubicación">
      <div className="gw-cub__head">
        <h2>Nueva cubicación</h2>
      </div>
      <section aria-label="Antecedentes">
        <ManifestStatus manifest={manifest} where="cubicacion" />
        {readable.length > 0 ? (
          <p>La cubicación revisará en conjunto {plural(readable.length, 'documento listo', 'documentos listos')} del proyecto.</p>
        ) : (
          !preparing && <p className="gw-muted">Ningún antecedente está listo para que el agente lo lea.</p>
        )}
        {itemCount > 0 && <p className="gw-muted">Itemizado del mandante: {plural(itemCount, 'partida', 'partidas')}.</p>}
        {ready.length > 0 && (
          <details className="gw-cub__plan">
            <summary>Listos ({ready.length})</summary>
            <ManifestList projectId={projectId} documents={ready} label="Listos" />
          </details>
        )}
        {others.length > 0 && (
          <details className="gw-cub__plan" open={preparing}>
            <summary>En preparación o descartados ({others.length})</summary>
            <ManifestList projectId={projectId} documents={others} label="En preparación o descartados" />
          </details>
        )}
        {needsScope && (
          <fieldset className="gw-cub__partial" aria-label="Alcance parcial">
            <legend>Sin leer ({blocked.length})</legend>
            <ManifestList projectId={projectId} documents={blocked} label="Sin leer" />
            <label className="gw-cub__source">
              <input type="checkbox" checked={partial} onChange={(event) => setPartial(event.target.checked)} />
              <span className="gw-wrap">
                Cubicar sin {blocked.length === 1 ? 'este documento' : `estos ${blocked.length} documentos`} (alcance parcial)
              </span>
            </label>
            {partial && (
              <>
                <div className="gw-field">
                  <label className="gw-label" htmlFor={ids.reason}>
                    Motivo del alcance parcial
                  </label>
                  <textarea id={ids.reason} className="gw-textarea" value={reason} onChange={(event) => setReason(event.target.value)} />
                </div>
                <div className="gw-field">
                  <label className="gw-label" htmlFor={ids.who}>
                    Quién decide
                  </label>
                  <input id={ids.who} className="gw-input" value={decidedBy} autoComplete="name" onChange={(event) => setDecidedBy(event.target.value)} />
                </div>
              </>
            )}
          </fieldset>
        )}
      </section>
      <div className="gw-field">
        <label className="gw-label" htmlFor={ids.scope}>
          Alcance (opcional)
        </label>
        <textarea id={ids.scope} className="gw-textarea" value={scope} onChange={(event) => setScope(event.target.value)} />
      </div>
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
      <div className="gw-cub__actions">
        <button type="submit" className="gw-btn gw-btn--primary" disabled={!canAsk} aria-busy={create.isPending}>
          {preparing ? 'Esperando la preparación' : needsScope ? 'Pedir cubicación con alcance parcial' : 'Pedir cubicación'}
        </button>
      </div>
    </form>
  );
}

/** HU-19 with the project package (CUB-01), computed in the browser: for plans uploaded on their own or a backend before 1.2. */
function PlanPicker({ projectId }: { projectId: string }) {
  const { plan, itemCount, isPending, error, refetch } = usePackagePlan(projectId);
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const scopeId = useId();
  const [scope, setScope] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  if (error) {
    return (
      <ErrorAlert onRetry={() => void refetch()} small>{errorMessage(error)}</ErrorAlert>
    );
  }
  if (isPending || !plan) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando los antecedentes">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '50%' }} />
      </div>
    );
  }

  const count = plan.included.length;
  const nothing = count === 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!plan || nothing) return setProblem('Sube un paquete o planos que el agente pueda revisar.');
    setProblem(null);
    const input: CreateRevisionInput = {
      sources: plan.sources,
      ...(plan.documentIds.length ? { document_ids: plan.documentIds } : {}),
      ...(scope.trim() ? { scope: scope.trim() } : {}),
    };
    try {
      const revision = await create.mutateAsync(input);
      navigate(paths.cubicacionRevision(projectId, revision.id));
    } catch (failure) {
      setProblem(errorMessage(failure));
    }
  }

  return (
    <form className="gw-card gw-card--pad gw-cub__form" onSubmit={submit} aria-label="Nueva cubicación">
      <div className="gw-cub__head">
        <h2>Nueva cubicación</h2>
      </div>
      <section aria-label="Antecedentes">
        {nothing ? (
          <p className="gw-muted">
            El proyecto todavía no tiene antecedentes listos. Sube los planos en PDF o el ZIP del proyecto en{' '}
            <Link to={paths.project(projectId)}>Hojas</Link>.
          </p>
        ) : (
          <p>La cubicación revisará en conjunto {plural(count, 'documento', 'documentos')} del proyecto.</p>
        )}
        {itemCount > 0 && <p className="gw-muted">Itemizado del mandante: {plural(itemCount, 'partida', 'partidas')}.</p>}
        {plan.processing > 0 && (
          <p className="gw-alert gw-alert--warning" role="status">
            {plural(plan.processing, 'documento se está', 'documentos se están')} preparando. Puedes esperar o pedir la cubicación sin{' '}
            {plan.processing === 1 ? 'él' : 'ellos'}.
          </p>
        )}
        {count > 0 && (
          <details className="gw-cub__plan">
            <summary>Incluidos ({count})</summary>
            <PlanEntryList entries={plan.included} label="Incluidos" />
          </details>
        )}
        {plan.itemLists.length > 0 && <PlanEntryList entries={plan.itemLists} label="Itemizado" />}
        {plan.excluded.length > 0 && (
          <details className="gw-cub__plan" open>
            <summary>Fuera de la cubicación ({plan.excluded.length})</summary>
            <PlanEntryList entries={plan.excluded} label="Fuera de la cubicación" />
          </details>
        )}
      </section>
      <div className="gw-field">
        <label className="gw-label" htmlFor={scopeId}>
          Alcance (opcional)
        </label>
        <textarea id={scopeId} className="gw-textarea" value={scope} onChange={(event) => setScope(event.target.value)} />
      </div>
      {problem && (
        <p className="gw-field-error" role="alert">
          {problem}
        </p>
      )}
      <div className="gw-cub__actions">
        <button type="submit" className="gw-btn gw-btn--primary" disabled={nothing || create.isPending} aria-busy={create.isPending}>
          {plan.processing === 0
            ? 'Pedir cubicación'
            : plan.processing === 1
              ? 'Pedir cubicación sin el que está en preparación'
              : `Pedir cubicación sin los ${plan.processing} en preparación`}
        </button>
      </div>
    </form>
  );
}

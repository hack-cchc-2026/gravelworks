import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import type { CreateRevisionInput } from '../api/cubicacion';
import { paths } from '../app/paths';
import { ErrorAlert } from '../ui/ErrorAlert';
import { PlanEntryList } from './PlanEntryList';
import { useCreateCubicacion, usePackagePlan } from './queries';

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * HU-19 with the project package (CUB-01): the agent gets every ready antecedent of the project with no plan to
 * choose. The view says what goes in, what stays out and why; documents still in preparation stay out only when the
 * person asks for it anyway.
 */
export function SourcePicker({ projectId }: { projectId: string }) {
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

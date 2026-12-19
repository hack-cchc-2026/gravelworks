import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import type { CreateRevisionInput, SelectedSource, SourceRole } from '../api/cubicacion';
import { paths } from '../app/paths';
import { ROLE_LABEL, unavailableText } from './format';
import { useCreateCubicacion, useCubicacionSources } from './queries';

/** HU-19: choose the sources (only ready ones) and the scope, and ask for a cubicación. */
export function SourcePicker({ projectId }: { projectId: string }) {
  const sources = useCubicacionSources(projectId);
  const create = useCreateCubicacion(projectId);
  const navigate = useNavigate();
  const scopeId = useId();
  const [chosen, setChosen] = useState<Map<string, SourceRole>>(new Map());
  const [scope, setScope] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  if (sources.error) {
    return (
      <div className="gw-alert" role="alert">
        <span>{errorMessage(sources.error)}</span>
        <button type="button" className="gw-btn gw-btn--sm" onClick={() => void sources.refetch()}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!sources.data) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando las fuentes">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '50%' }} />
      </div>
    );
  }

  const ready = sources.data.filter((source) => source.status === 'ready');
  const toggle = (versionId: string, role: SourceRole | null) =>
    setChosen((current) => {
      const next = new Map(current);
      if (role === null) next.delete(versionId);
      else next.set(versionId, role);
      return next;
    });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const selected: SelectedSource[] = [...chosen].map(([version_id, role]) => ({ version_id, role }));
    if (selected.length === 0) return setProblem('Elige al menos una fuente.');
    if (selected.filter((source) => source.role === 'item_list').length > 1) return setProblem('Elige un solo itemizado del mandante.');
    setProblem(null);
    const input: CreateRevisionInput = { sources: selected as CreateRevisionInput['sources'], ...(scope.trim() ? { scope: scope.trim() } : {}) };
    try {
      const revision = await create.mutateAsync(input);
      navigate(paths.cubicacionRevision(projectId, revision.id));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form className="gw-card gw-card--pad gw-cub__form" onSubmit={submit} aria-label="Nueva cubicación">
      <div className="gw-cub__head">
        <h2>Nueva cubicación</h2>
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setChosen(new Map(ready.map((source) => [source.version_id, source.allowed_roles[0]])))}>
          Elegir todas
        </button>
      </div>
      {sources.data.length === 0 ? (
        <p className="gw-muted">El proyecto todavía no tiene fuentes listas. Sube los planos en Hojas.</p>
      ) : (
        <ul className="gw-list gw-list--dense gw-cub__sources" aria-label="Fuentes">
          {sources.data.map((source) => {
            const isReady = source.status === 'ready';
            const role = chosen.get(source.version_id);
            return (
              <li key={source.version_id} className="gw-list__row">
                <label className="gw-cub__source">
                  <input
                    type="checkbox"
                    checked={role !== undefined}
                    disabled={!isReady}
                    onChange={(event) => toggle(source.version_id, event.target.checked ? source.allowed_roles[0] : null)}
                  />
                  <span className="gw-list__title gw-wrap">{source.name}</span>
                  {source.revision && <span className="gw-muted">Rev. {source.revision}</span>}
                </label>
                {!isReady ? (
                  <span className="gw-badge gw-badge--outline">{unavailableText(source)}</span>
                ) : source.allowed_roles.length > 1 ? (
                  <select
                    className="gw-select gw-input--sm gw-cub__role"
                    aria-label={`Rol de ${source.name}`}
                    value={role ?? source.allowed_roles[0]}
                    onChange={(event) => toggle(source.version_id, event.target.value as SourceRole)}
                  >
                    {source.allowed_roles.map((option) => (
                      <option key={option} value={option}>
                        {ROLE_LABEL[option]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="gw-badge">{ROLE_LABEL[source.allowed_roles[0]]}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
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
        <button type="submit" className="gw-btn gw-btn--primary" disabled={create.isPending} aria-busy={create.isPending}>
          Pedir cubicación ({chosen.size})
        </button>
      </div>
    </form>
  );
}

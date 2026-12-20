import { Link } from 'react-router-dom';
import { errorMessage } from '../api';
import type { PreparedArchive, UnavailableKind } from '../api/expediente';
import { paths } from '../app/paths';
import { packageVersion } from '../cubicacion/packagePlan';
import { PlanEntryList } from '../cubicacion/PlanEntryList';
import { usePackagePlan } from '../cubicacion/queries';
import { ErrorAlert } from '../ui/ErrorAlert';
import './upload.css';

const UNAVAILABLE_TEXT: Record<UnavailableKind, string> = {
  unsupported_format: 'El agente aún no puede leer este formato.',
  item_list_failed: 'No se pudo importar el itemizado.',
  several_item_lists: 'Hay más de un itemizado; falta elegir cuál usar.',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export type PreparingState = {
  /** Names of the ZIPs on their way. */
  pending: string[];
  /** The answer of the last preparation of this visit. */
  last: PreparedArchive | null;
  error: unknown;
};

/**
 * The project packages on Hojas (CUB-01): what each ZIP brought, with its discipline, version and preparation state,
 * including doubtful, failed and unreadable members. The list comes from the backend, so it is the same after a
 * reload; only the note about the last preparation belongs to this visit.
 */
export function PackagePanel({ projectId, preparing }: { projectId: string; preparing: PreparingState }) {
  const { plan, archives, itemCount, error, refetch } = usePackagePlan(projectId);
  const packaged = plan?.entries.filter((entry) => entry.archive !== null) ?? [];
  const last = preparing.last;

  return (
    <>
      {preparing.pending.length > 0 && (
        <p className="gw-alert gw-alert--info" role="status">
          Preparando {preparing.pending.join(', ')}
        </p>
      )}
      {preparing.error != null && <ErrorAlert>{errorMessage(preparing.error)}</ErrorAlert>}
      {last && (
        <div className="gw-alert gw-alert--info gw-package__note" role="status">
          <p>
            {last.filename}: {plural(last.file_count, 'archivo preparado', 'archivos preparados')}
            {last.item_count !== null ? `; ${plural(last.item_count, 'partida importada', 'partidas importadas')}` : ''}.
          </p>
          {last.unavailable.length > 0 && (
            <ul aria-label="Sin preparar">
              {last.unavailable.map((item) => (
                <li key={`${item.path}:${item.kind}`}>
                  {item.path}: {UNAVAILABLE_TEXT[item.kind]}
                </li>
              ))}
            </ul>
          )}
          <Link to={paths.cubicacion(projectId)}>Ir a Cubicación</Link>
        </div>
      )}
      {/* Without packages, a failing sources list belongs to Cubicación, not to Hojas. */}
      {error != null && (archives === undefined || archives.length > 0) && (
        <ErrorAlert onRetry={() => void refetch()}>{errorMessage(error)}</ErrorAlert>
      )}
      {plan && archives && archives.length > 0 && (
        <section className="gw-card gw-card--pad gw-package" aria-label="Antecedentes">
          <h2 className="gw-package__title">Antecedentes</h2>
          {itemCount > 0 && <p className="gw-muted">Itemizado del mandante: {plural(itemCount, 'partida', 'partidas')}.</p>}
          {[...archives]
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map((archive) => {
              const entries = packaged.filter((entry) => entry.archive?.id === archive.id);
              return (
                <div key={archive.id} className="gw-package__archive">
                  <h3 className="gw-package__name">
                    {archive.filename} <span className="gw-muted">· {packageVersion(archive.created_at)}</span>
                  </h3>
                  {entries.length === 0 ? (
                    <p className="gw-muted">El paquete no trajo archivos.</p>
                  ) : (
                    <PlanEntryList entries={entries} label={`Documentos de ${archive.filename}`} packageVersions={false} />
                  )}
                </div>
              );
            })}
        </section>
      )}
    </>
  );
}

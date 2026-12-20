import { Link } from 'react-router-dom';
import { errorMessage } from '../api';
import type { PreparedArchive, UnavailableKind } from '../api/expediente';
import { paths } from '../app/paths';
import { packageVersion } from '../cubicacion/packagePlan';
import { PlanEntryList } from '../cubicacion/PlanEntryList';
import { ManifestList, ManifestStatus } from '../cubicacion/ManifestList';
import { useManifest, usePackagePlan } from '../cubicacion/queries';
import { ErrorAlert } from '../ui/ErrorAlert';
import './upload.css';

const UNAVAILABLE_TEXT: Record<UnavailableKind, string> = {
  unsupported_format: 'El agente aún no puede leer este formato.',
  item_list_failed: 'No se pudo importar el itemizado.',
  several_item_lists: 'Hay más de un itemizado; falta elegir cuál usar.',
  item_list_already_imported: 'El estudio ya tiene un itemizado; falta decidir si este lo reemplaza.',
  unclassified_sheet: 'Planilla que no parece itemizado; falta clasificarla o descartarla.',
  needs_classification: 'Falta clasificar este archivo o descartarlo.',
  pages_partial: 'Algunas páginas no se pudieron preparar.',
  preparation_failed: 'No se pudo preparar este archivo.',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Metadata a zip made on a Mac carries: not an antecedent, so it is not listed. */
export const isArchiveNoise = (path: string): boolean =>
  path.split('/').some((part) => part === '__MACOSX' || part.startsWith('._') || part === '.DS_Store');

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
 * reload; only the note about the last preparation belongs to this visit. With a backend 1.2 (CUB-03) the states are
 * the live manifest's, asked again while something is being prepared, and a failed document can be retried.
 */
export function PackagePanel({ projectId, preparing }: { projectId: string; preparing: PreparingState }) {
  const { plan, archives, itemCount, error, refetch } = usePackagePlan(projectId);
  const manifest = useManifest(projectId).data;
  // macOS adds `__MACOSX/` folders and `._*` shadow files to a zip: they are discarded and never block, so they stay out.
  const live =
    manifest && manifest.state !== 'empty'
      ? { ...manifest, documents: manifest.documents.filter((doc) => !isArchiveNoise(doc.path)) }
      : null;
  const packaged = plan?.entries.filter((entry) => entry.archive !== null) ?? [];
  const last = preparing.last;
  const sortedArchives = [...(archives ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const orphans = live ? live.documents.filter((doc) => !sortedArchives.some((archive) => archive.id === doc.archive_id)) : [];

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
      {live && (
        <section className="gw-card gw-card--pad gw-package" aria-label="Antecedentes">
          <h2 className="gw-package__title">Antecedentes</h2>
          <ManifestStatus manifest={live} where="hojas" />
          {itemCount > 0 && <p className="gw-muted">Itemizado del mandante: {plural(itemCount, 'partida', 'partidas')}.</p>}
          {sortedArchives.map((archive) => {
            const documents = live.documents.filter((doc) => doc.archive_id === archive.id);
            if (documents.length === 0) return null;
            return (
              <div key={archive.id} className="gw-package__archive">
                <h3 className="gw-package__name">
                  {archive.filename} <span className="gw-muted">· {packageVersion(archive.created_at)}</span>
                </h3>
                <ManifestList projectId={projectId} documents={documents} label={`Documentos de ${archive.filename}`} />
              </div>
            );
          })}
          {orphans.length > 0 && (
            <div className="gw-package__archive">
              <h3 className="gw-package__name">Otros antecedentes</h3>
              <ManifestList projectId={projectId} documents={orphans} label="Otros antecedentes" />
            </div>
          )}
        </section>
      )}
      {!live && plan && archives && archives.length > 0 && (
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

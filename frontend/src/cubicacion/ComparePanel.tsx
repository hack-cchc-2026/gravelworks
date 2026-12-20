import { Link } from 'react-router-dom';
import { paths } from '../app/paths';
import { isEmptyDiff } from './compare';
import { OUTCOME_LABEL } from './format';
import { useParentChanges } from './parentChanges';

/**
 * HU-21, condensed: how the child differs from its parent, in one line. The change of each partida and the outcome of
 * its corrections live in that partida's detail (ParentChangeBlock), so this section does not grow with the revision.
 */
export function ComparePanel({ projectId }: { projectId: string }) {
  const changes = useParentChanges();
  if (!changes) return null;
  const { parentId, parentNumber, diff, outcomeCounts } = changes;
  return (
    <section className="gw-card gw-card--pad gw-cub__compare" aria-label="Comparación con la revisión madre">
      <div className="gw-cub__head">
        <h2>Cambios respecto de la revisión {parentNumber}</h2>
        <Link className="gw-btn gw-btn--text gw-btn--sm" to={paths.cubicacionRevision(projectId, parentId)}>
          Ver la revisión {parentNumber}
        </Link>
      </div>
      {isEmptyDiff(diff) && Object.keys(outcomeCounts).length === 0 ? (
        <p className="gw-muted">Las partidas no cambiaron.</p>
      ) : (
        <p className="gw-cub__summary">
          {!isEmptyDiff(diff) && <span>{diff.changed.length} cambiadas</span>}
          {diff.added.length > 0 && <span>{diff.added.length} agregadas</span>}
          {diff.removed.length > 0 && <span>{diff.removed.length} quitadas</span>}
          {Object.entries(outcomeCounts).map(([status, count]) => (
            <span key={status}>
              {count} {OUTCOME_LABEL[status as keyof typeof OUTCOME_LABEL].toLowerCase()}
            </span>
          ))}
        </p>
      )}
      <p className="gw-muted">Abre una partida para ver qué cambió frente a la revisión {parentNumber} y el resultado de sus correcciones.</p>
    </section>
  );
}

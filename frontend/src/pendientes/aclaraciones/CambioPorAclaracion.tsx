import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { referenceText } from './format';
import { useAclaraciones } from './store';
import './aclaraciones.css';

/**
 * «Cambió por la aclaración N.º X» under a partida whose dimension was changed by an aclaración, with the way to it.
 * Shows the latest one; renders nothing for a partida no aclaración changed.
 */
export function CambioPorAclaracion({ projectId, conditionId }: { projectId: string; conditionId: string }) {
  const { items } = useAclaraciones(projectId);
  let latest: { id: string; reference: string; at: string } | null = null;
  for (const item of items) {
    for (const link of item.links) {
      if (link.conditionId !== conditionId || link.cambio.kind !== 'dimension' || !link.applied) continue;
      if (latest === null || link.applied.at > latest.at) latest = { id: item.id, reference: item.reference, at: link.applied.at };
    }
  }
  if (latest === null) return null;
  return (
    <Link className="gw-acl__marker" to={paths.aclaracion(projectId, latest.id)}>
      Cambió por {referenceText(latest.reference)}
    </Link>
  );
}

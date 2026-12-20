import { ChevronRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { paths } from '../app/paths';
import { PrioridadTag } from './AccionCard';
import { useSubgerente } from './useSubgerente';
import './subgerente.css';

/** Dentro de un proyecto: lo mismo que la portada, filtrado a él, en una tarjeta compacta. */
export function SubgerenteCard({ projectId }: { projectId: string }) {
  const { portada, cargando } = useSubgerente({ projectId });
  const primeras = portada.pendientes.slice(0, 3);
  return (
    <section className="gw-card gw-card--pad gw-resumen__card gw-resumen__card--full gw-sub-mini" aria-label="El agente propone">
      <div className="gw-resumen__head">
        <h2>
          <Sparkles aria-hidden="true" /> El agente propone
        </h2>
        <Link to={paths.subgerente(projectId)} className="gw-btn gw-btn--text gw-btn--sm">
          Ver todo
        </Link>
      </div>
      {primeras.length === 0 ? (
        <p className="gw-muted">{cargando ? 'Estoy revisando el proyecto.' : 'No tengo nada pendiente para este proyecto.'}</p>
      ) : (
        <>
          <ul className="gw-resumen__rows">
            {primeras.map((accion) => (
              <li key={accion.id}>
                <Link to={`${paths.subgerente(projectId)}&accion=${encodeURIComponent(accion.id)}`} className="gw-resumen__row gw-sub-mini__row">
                  <PrioridadTag prioridad={accion.prioridad} />
                  <span className="gw-sub-mini__text">
                    <span className="gw-wrap">{accion.titulo}</span>
                  </span>
                  <ChevronRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          {portada.pendientes.length > primeras.length && (
            <p>
              <Link to={paths.subgerente(projectId)} className="gw-btn gw-btn--text gw-btn--sm">Y {portada.pendientes.length - primeras.length} más en la portada</Link>
            </p>
          )}
        </>
      )}
    </section>
  );
}

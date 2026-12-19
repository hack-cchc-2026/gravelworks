import { Box } from 'lucide-react';
import { Link } from 'react-router-dom';
import { resumenLinks } from './links';

/** Opens the 3D view. It only links: three.js loads in its own chunk when the view opens, never here. */
export function Model3dCard({ projectId }: { projectId: string }) {
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Modelo 3D">
      <div className="gw-resumen__head">
        <h2>Modelo 3D</h2>
      </div>
      <Box className="gw-resumen__icon" aria-hidden="true" />
      <p className="gw-muted">Lo que mediste, levantado con el alto o el espesor de cada partida.</p>
      <Link to={resumenLinks.vista3d(projectId)} className="gw-btn">
        Abrir vista 3D
      </Link>
    </section>
  );
}

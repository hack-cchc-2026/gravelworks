import { resumenLinks } from './links';
import { CardHead } from './StageCards';

/** Opens the 3D view. It only links: three.js loads in its own chunk when the view opens, never here. */
export function Model3dCard({ projectId }: { projectId: string }) {
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Modelo 3D">
      <CardHead title="Modelo 3D" to={resumenLinks.vista3d(projectId)} action="Abrir 3D" />
      <p className="gw-muted">Lo que mediste, levantado con el alto o el espesor de cada partida.</p>
    </section>
  );
}

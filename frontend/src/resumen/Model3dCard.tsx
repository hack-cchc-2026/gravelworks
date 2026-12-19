import { lazy, Suspense } from 'react';
import { useLevels } from '../vista3d/building/store';
import { resumenLinks } from './links';
import { CardHead } from './StageCards';

// three.js is large: the preview comes in its own chunk, after the summary is on screen.
const ModelPreview = lazy(() => import('../vista3d/preview/ModelPreview').then((module) => ({ default: module.ModelPreview })));

/** Without WebGL (some locked-down browsers, and jsdom) the card stays a link and three.js is never loaded. */
const canDraw3d = () => typeof window !== 'undefined' && 'WebGLRenderingContext' in window;

/** The model of the project, small and turning with the pointer, and the link to the 3D view: on the building once it has levels. */
export function Model3dCard({ projectId }: { projectId: string }) {
  const building = useLevels(projectId).levels.length > 0;
  return (
    <section className="gw-card gw-card--pad gw-resumen__card" aria-label="Modelo 3D">
      <CardHead title="Modelo 3D" to={building ? resumenLinks.vista3dEdificio(projectId) : resumenLinks.vista3d(projectId)} action="Abrir 3D" />
      {canDraw3d() && (
        <Suspense fallback={<div className="gw-skeleton gw-resumen__model" aria-busy="true" aria-label="Cargando el modelo 3D" />}>
          <ModelPreview projectId={projectId} className="gw-resumen__model" />
        </Suspense>
      )}
      <p className="gw-muted">
        {building ? 'El edificio con todos sus niveles, levantado con el alto o el espesor de cada partida.' : 'Lo que mediste, levantado con el alto o el espesor de cada partida.'}
      </p>
    </section>
  );
}

import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useRouteError } from 'react-router-dom';
import { paths } from '../app/paths';
import { isChunkLoadError, reloadForNewVersion } from '../app/chunkReload';

/**
 * What a screen shows when it breaks, instead of the default page of the router. A screen of an older version that
 * cannot load after a deploy reloads the page once by itself; anything else offers to reload. The raw error goes to
 * the console, never to the person.
 */
export function RouteErrorScreen() {
  const error = useRouteError();
  const stale = isChunkLoadError(error);
  const [reloading] = useState(() => stale && reloadForNewVersion());

  useEffect(() => {
    console.error(error);
  }, [error]);

  if (reloading) {
    return (
      <div className="gw-page gw-page--narrow" role="status">
        <div className="gw-card gw-empty">
          <RefreshCw aria-hidden="true" />
          <div>
            <h1>Hay una versión nueva</h1>
            <p className="gw-muted">Estamos cargándola. Tu trabajo guardado no se pierde.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="gw-page gw-page--narrow">
      <div className="gw-card gw-empty" role="alert">
        <TriangleAlert aria-hidden="true" />
        <div>
          <h1>{stale ? 'Hay una versión nueva de GravelWorks' : 'Esta pantalla tuvo un problema'}</h1>
          <p className="gw-muted">
            {stale ? 'Recarga la página para seguir con la última versión.' : 'Recarga la página. Si vuelve a pasar, avísanos qué estabas haciendo.'}
          </p>
        </div>
        <div className="gw-empty__actions">
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => window.location.reload()}>
            <RefreshCw aria-hidden="true" />
            Recargar
          </button>
          <Link to={paths.projects()} className="gw-btn">
            Ir a proyectos
          </Link>
        </div>
      </div>
    </div>
  );
}

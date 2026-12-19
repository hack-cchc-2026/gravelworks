import { Download } from 'lucide-react';
import { isIos, isStandalone, promptInstall, useCanInstall } from './install';
import './pwa.css';

/**
 * «Instalar app», inside the help of the top bar. It shows only when the browser offers the installation; on
 * iOS, where it never does, a short note says how to add the app. Installed already: nothing.
 */
export function InstallApp() {
  const canInstall = useCanInstall();
  if (isStandalone()) return null;
  if (canInstall) {
    return (
      <div className="gw-help__section gw-pwa-install">
        <button type="button" className="gw-btn gw-btn--block" onClick={() => void promptInstall()}>
          <Download aria-hidden="true" />
          Instalar app
        </button>
      </div>
    );
  }
  if (isIos()) {
    return (
      <section className="gw-help__section gw-pwa-install">
        <h3>Instalar app</h3>
        <p>En iPhone o iPad: toca Compartir y luego Agregar a inicio.</p>
      </section>
    );
  }
  return null;
}

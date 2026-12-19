import { RefreshCw, WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useOnline } from './useOnline';
import { applyUpdate, isUpdateReady, subscribeUpdate } from './register';
import './pwa.css';

/** The two quiet notices of the app: no network, and a new version waiting (it never reloads by itself). */
export function PwaNotices() {
  const online = useOnline();
  const updateReady = useSyncExternalStore(subscribeUpdate, isUpdateReady, () => false);
  if (online && !updateReady) return null;
  return (
    <div className="gw-toast-region gw-pwa-region">
      {!online && (
        <div className="gw-toast gw-pwa-toast" role="status">
          <WifiOff aria-hidden="true" />
          Sin conexión: ves lo guardado en este equipo
        </div>
      )}
      {updateReady && (
        <div className="gw-toast gw-pwa-toast" role="status">
          <RefreshCw aria-hidden="true" />
          Hay una versión nueva
          <button type="button" className="gw-toast__action" onClick={() => applyUpdate()}>
            Recargar
          </button>
        </div>
      )}
    </div>
  );
}

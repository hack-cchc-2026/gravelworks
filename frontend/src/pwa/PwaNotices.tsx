import { RefreshCw, WifiOff } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { applyUpdate, isUpdateReady, subscribeUpdate } from './register';
import './pwa.css';

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** Whether the browser says there is a network. It is a hint: a request can still fail with it «on». */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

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

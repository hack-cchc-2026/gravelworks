import { CircleAlert, CircleCheck, Clock, LoaderCircle } from 'lucide-react';
import { formatBytes } from './formatBytes';
import { failedPages, hasErrors, type UploadItem } from './uploadQueue';
import './upload.css';

type Props = {
  items: readonly UploadItem[];
  active: boolean;
  onRetry: (id: string) => void;
  onDismiss: () => void;
};

/** "2 listas · 0 con error · 3 en total", counted in sheets. */
function sheetSummary(item: UploadItem): string {
  const ready = `${item.pagesReady} ${item.pagesReady === 1 ? 'lista' : 'listas'}`;
  return `${ready} · ${failedPages(item)} con error · ${item.pageCount ?? 0} en total`;
}

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}

function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div className="gw-upload-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
      <div className="gw-upload-bar__fill" style={{ width: `${value}%` }} />
    </div>
  );
}

function FileRow({ item, onRetry }: { item: UploadItem; onRetry: (id: string) => void }) {
  const failed = item.phase === 'failed';
  const withErrors = hasErrors(item);

  return (
    <li className="gw-upload-row">
      <div className="gw-upload-row__line">
        {item.phase === 'queued' && <Clock aria-hidden="true" />}
        {(item.phase === 'sending' || item.phase === 'processing') && <LoaderCircle aria-hidden="true" className="gw-upload-spin" />}
        {item.phase === 'done' && !withErrors && <CircleCheck aria-hidden="true" className="gw-upload-row__ok" />}
        {(failed || (item.phase === 'done' && withErrors)) && <CircleAlert aria-hidden="true" className="gw-upload-row__bad" />}
        <span className="gw-upload-row__name" title={item.name}>
          {item.name}
        </span>
        <span className="gw-muted gw-num gw-upload-row__state">
          {item.phase === 'queued' && 'En espera'}
          {item.phase === 'sending' &&
            `Subiendo · ${percent(item.sent, item.size)} % · ${formatBytes(item.sent)} de ${formatBytes(item.size)}`}
          {item.phase === 'processing' && (item.pageCount === null ? 'Procesando el archivo' : `Procesando · ${sheetSummary(item)}`)}
          {item.phase === 'done' && sheetSummary(item)}
          {failed && (item.pageCount === null ? 'No se subió' : sheetSummary(item))}
        </span>
      </div>

      {item.phase === 'sending' && <Bar value={percent(item.sent, item.size)} label={`Transferencia de ${item.name}`} />}
      {item.phase === 'processing' && (
        <Bar value={percent(item.pagesReady, item.pageCount ?? 0)} label={`Hojas listas de ${item.name}`} />
      )}

      {item.progressUnavailable && item.phase === 'processing' && (
        <p className="gw-upload-row__note" role="status">
          No pudimos consultar el avance por un momento. La subida sigue en curso; volveremos a intentarlo enseguida.
        </p>
      )}

      {item.error && (
        <div className="gw-upload-row__error" role="alert">
          <div>
            <p>{item.error}</p>
            {item.detail && <p className="gw-upload-row__detail">Detalle del servidor: {item.detail}</p>}
          </div>
          {failed && item.canRetry && (
            <button type="button" className="gw-btn" aria-label={`Reintentar ${item.name}`} onClick={() => onRetry(item.id)}>
              Reintentar
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Progress of the uploads of the project, shown above the sheet list. */
export function UploadProgress({ items, active, onRetry, onDismiss }: Props) {
  if (items.length === 0) return null;
  const withErrors = items.some(hasErrors);
  const title = active ? 'Subiendo y procesando los planos' : withErrors ? 'La subida terminó con errores' : 'Subida completa';

  return (
    <section className="gw-card gw-upload-panel" aria-label="Subida de planos">
      <div className="gw-upload-panel__head">
        <div>
          <p className="gw-upload-panel__title" role="status">
            {title}
          </p>
          {active && (
            <p className="gw-muted">
              Quédate en esta pantalla hasta que termine la transferencia. Cada hoja aparece abajo cuando queda lista.
            </p>
          )}
        </div>
        {!active && (
          <button type="button" className="gw-btn gw-btn--ghost" onClick={onDismiss}>
            Cerrar
          </button>
        )}
      </div>
      <ul className="gw-upload-panel__files" aria-label="Archivos en subida">
        {items.map((item) => (
          <FileRow key={item.id} item={item} onRetry={onRetry} />
        ))}
      </ul>
    </section>
  );
}

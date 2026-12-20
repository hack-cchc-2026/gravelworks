import { X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { DxfViewer } from './DxfViewer';
import { type DxfDrawing, DxfReadError, parseDxf } from './parseDxf';
import './dxf.css';

/**
 * Vista previa de un DXF que ya está en el proyecto (un antecedente). Lo descarga desde `src`, lo lee en el navegador
 * y lo muestra solo para mirarlo; no calcula cantidades ni cambia nada en el backend.
 */
export function DxfPreviewDialog({ name, src, onClose }: { name: string; src: string; onClose: () => void }) {
  const titleId = useId();
  const [drawing, setDrawing] = useState<DxfDrawing | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const controller = new AbortController();
    setDrawing(null);
    setError(null);
    (async () => {
      try {
        const response = await fetch(src, { credentials: 'same-origin', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        setDrawing(parseDxf(await response.text()));
      } catch (e) {
        if (controller.signal.aborted) return;
        setError(e instanceof DxfReadError ? e.message : 'No se pudo cargar el plano.');
      }
    })();
    return () => controller.abort();
  }, [src]);

  return createPortal(
    <div className="gw-dxf-dialog" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="gw-dxf-dialog__panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="gw-dxf-dialog__head">
          <h2 id={titleId}>Ver DXF: {name}</h2>
          <button type="button" className="gw-btn" onClick={onClose} aria-label="Cerrar">
            <X aria-hidden="true" />
          </button>
        </div>
        {error && <p role="alert" className="gw-muted">{error}</p>}
        {!error && !drawing && <p className="gw-muted" role="status">Cargando plano</p>}
        {drawing && <DxfViewer drawing={drawing} />}
      </div>
    </div>,
    document.body,
  );
}

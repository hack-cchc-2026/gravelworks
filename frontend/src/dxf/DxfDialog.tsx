import { X } from 'lucide-react';
import { type ChangeEvent, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { DxfViewer } from './DxfViewer';
import { type DxfDrawing, DxfReadError, parseDxf } from './parseDxf';
import './dxf.css';

/**
 * Visor de un DXF que la persona elige desde su computador. El archivo no se sube: se lee aquí
 * en el navegador y se cierra con el diálogo.
 */
export function DxfDialog({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const [drawing, setDrawing] = useState<DxfDrawing | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const onChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setName(file.name);
    setError(null);
    setDrawing(null);
    try {
      setDrawing(parseDxf(await file.text()));
    } catch (e) {
      setError(e instanceof DxfReadError ? e.message : 'No se pudo leer el archivo.');
    }
  };

  return createPortal(
    <div className="gw-dxf-dialog" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="gw-dxf-dialog__panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="gw-dxf-dialog__head">
          <h2 id={titleId}>Ver DXF{name ? `: ${name}` : ''}</h2>
          <button type="button" className="gw-btn" onClick={onClose} aria-label="Cerrar">
            <X aria-hidden="true" />
          </button>
        </div>
        <label className="gw-btn gw-btn--primary" style={{ alignSelf: 'flex-start' }}>
          Elegir archivo DXF
          <input type="file" accept=".dxf" onChange={onChange} hidden />
        </label>
        {error && <p role="alert" className="gw-muted">{error}</p>}
        {drawing && <DxfViewer drawing={drawing} />}
      </div>
    </div>,
    document.body,
  );
}

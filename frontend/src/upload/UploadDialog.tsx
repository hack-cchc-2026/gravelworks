import { CloudUpload, FileText, X } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { plural } from '../lib/format';
import { formatBytes } from './formatBytes';
import type { UploadEntry } from './uploadQueue';
import { type FileCheck, UPLOAD_ACCEPT, validateFile } from './validateFile';
import './upload.css';

type Selected = { key: number; file: File; check: FileCheck };

const FOCUSABLE = 'button:not(:disabled), [href], input:not([hidden]):not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Modal to choose the plans to upload. It only collects and checks the files:
 * «Subir» hands the valid ones to the caller, which closes it and shows the progress.
 */
export function UploadDialog({ onClose, onUpload }: { onClose: () => void; onUpload: (entries: UploadEntry[]) => void }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const browseRef = useRef<HTMLButtonElement>(null);
  const nextKey = useRef(1);
  const [selected, setSelected] = useState<Selected[]>([]);
  const [dragging, setDragging] = useState(false);

  // Focus moves into the dialog and returns to where it was when it closes.
  useEffect(() => {
    const previous = document.activeElement;
    browseRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  const valid = selected.flatMap(({ file, check }): UploadEntry[] =>
    check.ok ? [check.zip ? { file, mime: check.mime, zip: true } : check.dwg ? { file, mime: check.mime, dwg: true } : { file, mime: check.mime }] : [],
  );
  const skipped = selected.length - valid.length;

  function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const added = Array.from(files, (file) => {
      const key = nextKey.current;
      nextKey.current += 1;
      return { key, file, check: validateFile(file) };
    });
    setSelected((current) => [...current, ...added]);
  }

  function onPick(event: ChangeEvent<HTMLInputElement>) {
    addFiles(event.target.files);
    // So the same file can be chosen again after removing it.
    event.target.value = '';
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    addFiles(event.dataTransfer.files);
  }

  function remove(key: number) {
    setSelected((current) => current.filter((item) => item.key !== key));
    // The button that had the focus is gone; keep the focus inside the dialog.
    dialogRef.current?.focus();
  }

  // Escape closes and Tab stays inside. On the document, so both still work
  // when the focus is on nothing (for example, right after a click on the backdrop).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      const outside = !dialog.contains(current) || current === dialog;
      if (event.shiftKey && (current === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (current === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return createPortal(
    <div
      className="gw-dialog-backdrop"
      onMouseDown={(event) => {
        // A stray click outside must not throw away the files already chosen.
        if (event.target === event.currentTarget && selected.length === 0) onClose();
      }}
      // A file dropped next to the zone must not make the browser open it.
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => event.preventDefault()}
    >
      <div
        ref={dialogRef}
        className="gw-card gw-upload-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="gw-upload-dialog__head">
          <h2 id={titleId}>Subir archivos</h2>
          <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="gw-upload-dialog__body">
          <div
            className={dragging ? 'gw-upload-zone gw-upload-zone--over' : 'gw-upload-zone'}
            onDragEnter={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragOver={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setDragging(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={(event) => {
              event.stopPropagation();
              onDrop(event);
            }}
          >
            <CloudUpload aria-hidden="true" />
            <p className="gw-upload-zone__title">Arrastra tus planos o un paquete ZIP hasta aquí</p>
            <p className="gw-muted">PDF, JPG, PNG, DWG o ZIP con antecedentes, de hasta 200 MB cada uno.</p>
            <button ref={browseRef} type="button" className="gw-btn" onClick={() => inputRef.current?.click()}>
              Elegir archivos
            </button>
            <input ref={inputRef} type="file" multiple hidden accept={UPLOAD_ACCEPT} onChange={onPick} data-testid="upload-input" />
          </div>

          {selected.length > 0 && (
            <div className="gw-upload-selection">
              <p className="gw-muted" aria-live="polite">
                {plural(selected.length, 'archivo elegido', 'archivos elegidos')}
                {skipped > 0 && ` · ${plural(skipped, 'no se subirá', 'no se subirán')}`}
              </p>
              <ul className="gw-upload-files" aria-label="Archivos elegidos">
                {selected.map(({ key, file, check }) => (
                  <li key={key} className="gw-upload-file">
                    <FileText aria-hidden="true" />
                    <div className="gw-upload-file__text">
                      <span className="gw-upload-file__name" title={file.name}>
                        {file.name}
                      </span>
                      {check.ok ? (
                        <span className="gw-muted gw-num">{formatBytes(file.size)}</span>
                      ) : (
                        <span className="gw-field-error">{check.message}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="gw-btn gw-btn--ghost"
                      aria-label={`Quitar ${file.name}`}
                      onClick={() => remove(key)}
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="gw-upload-dialog__foot">
          <button type="button" className="gw-btn gw-btn--ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="gw-btn gw-btn--primary" disabled={valid.length === 0} onClick={() => onUpload(valid)}>
            Subir
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

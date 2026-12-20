import { RotateCw } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '../api';
import type { LiveManifest, ManifestDocument } from '../api/cubicacion';
import { DxfPreviewDialog } from '../dxf/DxfPreviewDialog';
import { docKind, docReason, DOC_STATE_LABEL, DOC_STATE_TONE, needsDecision, pagesText, plural, preparingDocs } from './manifestFormat';
import { useRetryDocument } from './queries';

const baseName = (path: string) => path.split('/').filter(Boolean).pop() ?? path;

/** A ready DXF can be previewed; the other formats are not drawn here. */
const isPreviewable = (doc: ManifestDocument) => doc.state === 'ready' && doc.format?.toLowerCase() === 'dxf';

/**
 * The antecedents as the manifest reads them now: discipline, version, state and what happens to each one in the next
 * cubicación. A failed document can be retried from here, and a ready DXF can be previewed by pressing its name.
 */
export function ManifestList({ projectId, documents, label }: { projectId: string; documents: ManifestDocument[]; label: string }) {
  const retry = useRetryDocument(projectId);
  const [preview, setPreview] = useState<ManifestDocument | null>(null);
  return (
    <>
      <ul className="gw-list gw-list--dense gw-cub__sources" aria-label={label}>
        {documents.map((doc) => {
          const pages = pagesText(doc);
          return (
            <li key={doc.document_id} className="gw-list__row gw-cub__entry">
              {isPreviewable(doc) ? (
                <button
                  type="button"
                  className="gw-list__title gw-wrap gw-btn gw-btn--text gw-btn--sm"
                  title={doc.path}
                  aria-label={`Ver ${baseName(doc.path)}`}
                  onClick={() => setPreview(doc)}
                >
                  {baseName(doc.path)}
                </button>
              ) : (
                <span className="gw-list__title gw-wrap" title={doc.path}>
                  {baseName(doc.path)}
                </span>
              )}
              <span className="gw-muted gw-cub__kind">{docKind(doc)}</span>
              {doc.version > 1 && <span className="gw-muted gw-cub__version">Versión {doc.version}</span>}
              <span className={`gw-badge gw-cub__state ${DOC_STATE_TONE[doc.state]}`}>{DOC_STATE_LABEL[doc.state]}</span>
              {pages && <span className="gw-muted gw-cub__extra">{pages}</span>}
              {doc.state !== 'ready' && <span className="gw-muted gw-cub__reason">{docReason(doc)}</span>}
              {doc.state === 'failed' && (
                <button
                  type="button"
                  className="gw-btn gw-btn--text gw-btn--sm gw-cub__extra"
                  aria-label={`Reintentar ${baseName(doc.path)}`}
                  disabled={retry.isPending && retry.variables === doc.document_id}
                  onClick={() => retry.mutate(doc.document_id)}
                >
                  <RotateCw aria-hidden="true" /> Reintentar
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {retry.error != null && (
        <p className="gw-field-error" role="alert">
          {errorMessage(retry.error)}
        </p>
      )}
      {preview && (
        <DxfPreviewDialog
          name={baseName(preview.path)}
          src={`/api/projects/${encodeURIComponent(projectId)}/study/documents/${encodeURIComponent(preview.document_id)}/content`}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}

/** One line with the state of the whole manifest: preparing (it updates by itself), waiting for a decision, or ready. */
export function ManifestStatus({ manifest, where }: { manifest: LiveManifest; where: 'hojas' | 'cubicacion' }) {
  if (manifest.state === 'preparing') {
    const count = preparingDocs(manifest).length;
    return (
      <p className="gw-alert gw-alert--info" role="status">
        <span className="gw-spinner" aria-hidden="true" />
        <span>
          Preparando {plural(count, 'documento', 'documentos')}. La lista se actualiza sola
          {where === 'cubicacion' ? '; la cubicación se puede pedir cuando terminen.' : '.'}
        </span>
      </p>
    );
  }
  if (manifest.state === 'needs_scope_decision') {
    const count = manifest.documents.filter(needsDecision).length;
    return (
      <p className="gw-alert gw-alert--warning gw-wrap" role="status">
        {plural(count, 'documento no se puede leer o falta revisarlo', 'documentos no se pueden leer o falta revisarlos')}.{' '}
        {where === 'hojas' ? 'Para cubicar sin ellos hay que decidirlo en Cubicación.' : 'Para cubicar sin ellos, decide el alcance parcial abajo.'}
      </p>
    );
  }
  if (manifest.state === 'ready') {
    return (
      <p className="gw-muted" role="status">
        Todos los antecedentes están listos para cubicar.
      </p>
    );
  }
  return null;
}

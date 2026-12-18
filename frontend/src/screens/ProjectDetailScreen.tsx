import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, FileStack, Pencil, Upload } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, type Page } from '../api';
import { useApi } from '../api/context';
import { queryKeys, usePages, useProject } from '../api/queries';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { UploadDialog } from '../upload/UploadDialog';
import { UploadProgress } from '../upload/UploadProgress';
import type { UploadEntry } from '../upload/uploadQueue';
import { useUploads } from '../upload/useUploads';
import './projects.css';
import './screens.css';

const STATUS_LABEL: Record<Page['status'], string> = {
  pending: 'Procesando',
  ready: 'Lista',
  failed: 'Con error',
};

/** Project with its sheets: upload plans, follow their progress, rename a sheet and open the editor. */
export function ProjectDetailScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const pages = usePages(projectId);
  const uploads = useUploads(projectId);
  const [choosingFiles, setChoosingFiles] = useState(false);

  if (project.isError) {
    return (
      <div className="gw-page">
        <div className="gw-alert" role="alert">
          <span>{errorMessage(project.error)}</span>
          <Link to={paths.projects()} className="gw-btn">
            Volver a proyectos
          </Link>
        </div>
      </div>
    );
  }

  // The API sorts by `page_number`, so the first ready sheet is the lowest one.
  const firstReady = pages.data?.find((page) => page.status === 'ready');

  function startUpload(entries: UploadEntry[]) {
    uploads.add(entries);
    setChoosingFiles(false);
  }

  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <div>
          <Link to={paths.projects()} className="gw-page__crumb">
            <ChevronLeft aria-hidden="true" />
            Proyectos
          </Link>
          <h1>{project.data?.name ?? <span className="gw-skeleton" style={{ display: 'inline-block', width: 260, height: 26 }} />}</h1>
          {pages.isSuccess && <p className="gw-muted">{plural(pages.data.length, 'hoja', 'hojas')}</p>}
        </div>
        <div className="gw-detail__actions">
          <button type="button" className={firstReady ? 'gw-btn' : 'gw-btn gw-btn--primary'} onClick={() => setChoosingFiles(true)}>
            <Upload aria-hidden="true" />
            Subir planos
          </button>
          {firstReady ? (
            <Link to={paths.page(projectId, firstReady.id)} className="gw-btn gw-btn--primary">
              Abrir plano
            </Link>
          ) : (
            <button type="button" className="gw-btn" disabled title="Todavía no hay hojas listas para abrir">
              Abrir plano
            </button>
          )}
        </div>
      </div>

      <UploadProgress items={uploads.items} active={uploads.active} onRetry={uploads.retry} onDismiss={uploads.dismiss} />

      {pages.isError && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(pages.error)}</span>
          <button type="button" className="gw-btn" onClick={() => pages.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {pages.isSuccess && pages.data.length === 0 && (
        <div className="gw-card gw-empty">
          <FileStack aria-hidden="true" />
          <div>
            <h2>Este proyecto no tiene planos</h2>
            <p className="gw-muted">Sube un PDF, JPG o PNG para ver sus hojas aquí.</p>
          </div>
        </div>
      )}

      {pages.isSuccess && pages.data.length > 0 && (
        <ul className="gw-card gw-list" aria-label="Hojas">
          {pages.data.map((page) => (
            <SheetRow key={page.id} projectId={projectId} page={page} />
          ))}
        </ul>
      )}

      {choosingFiles && <UploadDialog onClose={() => setChoosingFiles(false)} onUpload={startUpload} />}
    </div>
  );
}

function useRenamePage(projectId: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pageId, name }: { pageId: string; name: string }) => api.renamePage(pageId, name),
    onSuccess: (renamed) => {
      // The list shows the new name at once; the refetch only confirms it.
      queryClient.setQueryData<Page[]>(queryKeys.pages(projectId), (current) =>
        current?.map((page) => (page.id === renamed.id ? renamed : page)),
      );
      queryClient.setQueryData(queryKeys.page(renamed.id), renamed);
      void queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) });
    },
  });
}

/** One sheet. Only a ready sheet links to the editor; any sheet can be renamed in place. */
function SheetRow({ projectId, page }: { projectId: string; page: Page }) {
  const rename = useRenamePage(projectId);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(page.name);
  const renameButton = useRef<HTMLButtonElement>(null);
  const focusButtonOnClose = useRef(false);
  const trimmed = draft.trim();

  useEffect(() => {
    if (!editing && focusButtonOnClose.current) {
      focusButtonOnClose.current = false;
      renameButton.current?.focus();
    }
  }, [editing]);

  function open() {
    rename.reset();
    setDraft(page.name);
    setEditing(true);
  }

  function close() {
    focusButtonOnClose.current = true;
    setEditing(false);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!trimmed || rename.isPending) return;
    if (trimmed === page.name) {
      close();
      return;
    }
    rename.mutate({ pageId: page.id, name: trimmed }, { onSuccess: close });
  }

  if (editing) {
    return (
      <li className="gw-sheet">
        <form className="gw-list__row gw-sheet__form" onSubmit={save} aria-label={`Renombrar ${page.name}`}>
          <span className="gw-muted gw-num">{page.page_number}</span>
          <input
            className="gw-input"
            aria-label="Nombre de la hoja"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') close();
            }}
            maxLength={255}
            autoFocus
            autoComplete="off"
          />
          <button type="submit" className="gw-btn gw-btn--primary" disabled={!trimmed || rename.isPending}>
            {rename.isPending ? 'Guardando' : 'Guardar'}
          </button>
          <button type="button" className="gw-btn gw-btn--ghost" onClick={close}>
            Cancelar
          </button>
          {rename.isError && (
            <p className="gw-field-error gw-sheet__error" role="alert">
              {errorMessage(rename.error)}
            </p>
          )}
        </form>
      </li>
    );
  }

  return (
    <li className="gw-sheet">
      {page.status === 'ready' ? (
        <Link to={paths.page(projectId, page.id)} className="gw-list__row gw-list__row--link gw-sheet__main">
          <span className="gw-muted gw-num">{page.page_number}</span>
          <span className="gw-list__title">{page.name}</span>
          <span className="gw-badge">{page.scale ? 'Con escala' : 'Sin escala'}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <div className="gw-list__row gw-sheet__main">
          <span className="gw-muted gw-num">{page.page_number}</span>
          <span className="gw-list__title gw-muted">{page.name}</span>
          <span className="gw-badge">{STATUS_LABEL[page.status]}</span>
          <span className="gw-sheet__no-link" aria-hidden="true" />
        </div>
      )}
      <button
        ref={renameButton}
        type="button"
        className="gw-btn gw-btn--ghost gw-sheet__rename"
        aria-label={`Renombrar ${page.name}`}
        title="Renombrar"
        onClick={open}
      >
        <Pencil aria-hidden="true" />
      </button>
    </li>
  );
}

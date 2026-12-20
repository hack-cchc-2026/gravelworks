import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileImage, FileSpreadsheet, FileStack, FileText, Pencil, Upload } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, type Page } from '../api';
import { useApi } from '../api/context';
import { queryKeys, useProject } from '../api/queries';
import { paths } from '../app/paths';
import { quantitiesFileName } from '../export/filenames';
import { ProjectActions } from '../project/ProjectLayout';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { UploadDialog } from '../upload/UploadDialog';
import { UploadProgress } from '../upload/UploadProgress';
import type { UploadEntry } from '../upload/uploadQueue';
import { useUploads } from '../upload/useUploads';
import { prepareArchive, type PreparedArchive } from '../upload/prepareArchive';
import './projects.css';
import './screens.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useHojasView } from '../assistant/views/hojas';

const STATUS_LABEL: Record<Page['status'], string> = {
  pending: 'Procesando',
  ready: 'Lista',
  failed: 'Con error',
};

const PENDING_REFRESH_MS = 2000;

/**
 * Sheets of the project, on the same cache entry as `usePages`. While one is
 * pending it asks again every 2 s, so a sheet that was still processing when
 * the screen opened turns ready alone; with none pending it stops asking.
 */
function useSheets(projectId: string) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.pages(projectId),
    queryFn: () => api.listPages(projectId),
    refetchInterval: (query) => (query.state.data?.some((page) => page.status === 'pending') ? PENDING_REFRESH_MS : false),
  });
}

/** Project with its sheets: upload plans, follow their progress, rename a sheet and open the editor. */
export function ProjectDetailScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useHojasView(projectId));
  const api = useApi();
  const project = useProject(projectId);
  const pages = useSheets(projectId);
  const uploads = useUploads(projectId);
  const [choosingFiles, setChoosingFiles] = useState(false);
  const queryClient = useQueryClient();
  const [preparingArchive, setPreparingArchive] = useState(false);
  const [archiveResult, setArchiveResult] = useState<PreparedArchive | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  // The API sorts by `page_number`, so the first ready sheet is the lowest one.
  const firstReady = pages.data?.find((page) => page.status === 'ready');

  function startUpload(entries: UploadEntry[]) {
    const ordinary = entries.filter((entry) => !entry.zip);
    const archives = entries.filter((entry) => entry.zip);
    if (ordinary.length) uploads.add(ordinary);
    if (archives.length) void (async () => {
      setPreparingArchive(true); setArchiveError(null); setArchiveResult(null);
      try {
        for (const entry of archives) setArchiveResult(await prepareArchive(projectId, entry.file));
        await queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) });
        await queryClient.invalidateQueries({ queryKey: queryKeys.cubicacionSources(projectId) });
      } catch (error) { setArchiveError(errorMessage(error)); }
      finally { setPreparingArchive(false); }
    })();
    setChoosingFiles(false);
  }

  const more: OverflowMenuItem[] = [
    {
      label: 'Abrir plano',
      icon: <FileImage aria-hidden="true" />,
      to: firstReady ? paths.page(projectId, firstReady.id) : undefined,
      disabled: !firstReady,
      title: firstReady ? undefined : 'Todavía no hay hojas listas para abrir',
    },
    {
      label: 'Exportar a Excel',
      icon: <FileSpreadsheet aria-hidden="true" />,
      href: api.exportXlsxUrl(projectId),
      download: quantitiesFileName(project.data?.name, 'xlsx'),
      title: 'Cantidades del proyecto (Excel)',
    },
    {
      label: 'Exportar a CSV',
      icon: <FileText aria-hidden="true" />,
      href: api.exportCsvUrl(projectId),
      download: quantitiesFileName(project.data?.name, 'csv'),
      title: 'Cantidades del proyecto (CSV)',
    },
  ];

  return (
    <>
      <ProjectActions compactItems={[{ label: 'Subir planos', icon: <Upload aria-hidden="true" />, onSelect: () => setChoosingFiles(true) }, ...more]}>
        <button type="button" className="gw-btn gw-btn--primary" onClick={() => setChoosingFiles(true)}>
          <Upload aria-hidden="true" />
          Subir planos
        </button>
        <OverflowMenu items={more} />
      </ProjectActions>

      <UploadProgress items={uploads.items} active={uploads.active} onRetry={uploads.retry} onDismiss={uploads.dismiss} />
      {preparingArchive && <p role="status">Preparando antecedentes del paquete…</p>}
      {archiveError && <p role="alert" className="gw-alert">{archiveError}</p>}
      {archiveResult && <div role="status" className="gw-alert">
        <p>{archiveResult.filename}: {archiveResult.file_count} archivos preparados; {archiveResult.item_count ?? 0} partidas importadas.</p>
        {archiveResult.unavailable.length > 0 && <ul>{archiveResult.unavailable.map((item) => <li key={item.path}>{item.path}: {item.reason}</li>)}</ul>}
        <Link to={paths.cubicacion(projectId)}>Ir a Cubicación</Link>
      </div>}

      {pages.isError && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(pages.error)}</span>
          <button type="button" className="gw-btn" onClick={() => pages.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {pages.isPending && (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando las hojas">
          {[0, 1].map((i) => (
            <div key={i} className="gw-list__row">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: `${40 - i * 8}%` }} />
            </div>
          ))}
        </div>
      )}

      {pages.isSuccess && pages.data.length === 0 && (
        <div className="gw-card gw-empty">
          <FileStack aria-hidden="true" />
          <div>
            <h2>Este proyecto no tiene planos</h2>
            <p className="gw-muted">Sube planos o un ZIP con los antecedentes del proyecto.</p>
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
    </>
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
            onBlur={(event) => {
              // Leaving the field cancels, like Escape, unless the focus goes to the buttons of the row,
              // a save is on its way, or it was the whole window that lost the focus.
              const next = event.relatedTarget;
              if (next instanceof Node && event.currentTarget.form?.contains(next)) return;
              if (rename.isPending || !document.hasFocus()) return;
              setEditing(false);
            }}
            maxLength={255}
            autoFocus
            autoComplete="off"
          />
          {/* Pressing a button of the row must not blur the field first: some browsers do not focus a clicked button. */}
          <button
            type="submit"
            className="gw-btn gw-btn--primary"
            disabled={!trimmed || rename.isPending}
            onMouseDown={(event) => event.preventDefault()}
          >
            {rename.isPending ? 'Guardando' : 'Guardar'}
          </button>
          <button type="button" className="gw-btn gw-btn--ghost" onClick={close} onMouseDown={(event) => event.preventDefault()}>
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
          <span className={page.scale ? 'gw-badge gw-badge--success' : 'gw-badge'}>{page.scale ? 'Con escala' : 'Sin escala'}</span>
          <ChevronRight aria-hidden="true" />
        </Link>
      ) : (
        <div className="gw-list__row gw-sheet__main">
          <span className="gw-muted gw-num">{page.page_number}</span>
          <span className="gw-list__title gw-muted">{page.name}</span>
          <span className={page.status === 'failed' ? 'gw-badge gw-badge--danger' : 'gw-badge'}>{STATUS_LABEL[page.status]}</span>
          <span className="gw-sheet__no-link" aria-hidden="true" />
        </div>
      )}
      <OverflowMenu
        label={`Más acciones de ${page.name}`}
        buttonRef={renameButton}
        className="gw-sheet__more"
        items={[{ label: 'Renombrar', icon: <Pencil aria-hidden="true" />, onSelect: open }]}
      />
    </li>
  );
}

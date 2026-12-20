import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, FileImage, FileSpreadsheet, FileStack, FileText, Pencil, Upload } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, type Page } from '../api';
import type { ManifestDocument } from '../api/cubicacion';
import { useApi } from '../api/context';
import { queryKeys, useProject } from '../api/queries';
import { paths } from '../app/paths';
import { quantitiesFileName } from '../export/filenames';
import { ProjectActions } from '../project/ProjectLayout';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { UploadDialog } from '../upload/UploadDialog';
import { DxfDialog } from '../dxf/DxfDialog';
import { DxfPreviewDialog } from '../dxf/DxfPreviewDialog';
import { UploadProgress } from '../upload/UploadProgress';
import type { UploadEntry } from '../upload/uploadQueue';
import { useUploads } from '../upload/useUploads';
import { PackagePanel, type PreparingState } from '../upload/PackagePanel';
import { useManifest, usePackagePlan, usePrepareArchive } from '../cubicacion/queries';
import { isSupportingPage, manifestReadyPageCount, sheetsEmptyState, supportingPdfStems } from './supportingSheets';
import './projects.css';
import './screens.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useHojasView } from '../assistant/views/hojas';
import { EmptyState } from '../ui/EmptyState';
import { ErrorAlert } from '../ui/ErrorAlert';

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

const baseName = (path: string) => path.split('/').filter(Boolean).pop() ?? path;

/** Project with its sheets: upload plans, follow their progress, rename a sheet and open the editor. */
export function ProjectDetailScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useHojasView(projectId));
  const api = useApi();
  const queryClient = useQueryClient();
  const project = useProject(projectId);
  const pages = useSheets(projectId);
  // Pages of a supporting PDF (memoria, ficha) are not plans: Hojas shows the sheets to measure only.
  const manifest = useManifest(projectId).data;
  const { plan } = usePackagePlan(projectId);
  const stems = supportingPdfStems(manifest);
  const plans = pages.data?.filter((page) => !isSupportingPage(page, stems));
  const supporting = pages.data?.filter((page) => isSupportingPage(page, stems)) ?? [];
  // When every page reads as supporting, the classification is wrong for this project: show them all as sheets
  // rather than saying it has no plans.
  const sheets = plans && plans.length === 0 ? pages.data : plans;
  const hiddenSupporting = sheets === plans ? supporting : [];
  const emptyState = sheetsEmptyState(manifest, plan);
  const uploads = useUploads(projectId);
  const [choosingFiles, setChoosingFiles] = useState(false);
  const [viewingDxf, setViewingDxf] = useState(false);
  const [previewDxf, setPreviewDxf] = useState<ManifestDocument | null>(null);
  const prepare = usePrepareArchive(projectId);
  const [preparing, setPreparing] = useState<PreparingState>({ pending: [], last: null, error: null });

  // When a ZIP finishes preparing plans in the background, refresh `pages` so rasterized sheets appear without reload (#179).
  const wasManifestPreparing = useRef(false);
  const lastManifestReadyPages = useRef(0);
  const manifestReadyPages = manifestReadyPageCount(manifest);
  useEffect(() => {
    wasManifestPreparing.current = false;
    lastManifestReadyPages.current = 0;
  }, [projectId]);
  useEffect(() => {
    const isPreparing = manifest?.state === 'preparing';
    const finishedPreparing = wasManifestPreparing.current && manifest !== undefined && !isPreparing;
    wasManifestPreparing.current = isPreparing;
    const moreReadyPages =
      pages.isSuccess &&
      manifestReadyPages > lastManifestReadyPages.current &&
      manifestReadyPages > (pages.data?.length ?? 0);
    if (pages.isSuccess && manifestReadyPages > lastManifestReadyPages.current) {
      lastManifestReadyPages.current = manifestReadyPages;
    }
    if (finishedPreparing || moreReadyPages) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.pages(projectId) });
    }
  }, [manifest, manifestReadyPages, pages.isSuccess, pages.data?.length, projectId, queryClient]);

  // The API sorts by `page_number`, so the first ready sheet is the lowest one.
  const firstReady = sheets?.find((page) => page.status === 'ready');

  /** Plans go to the usual queue; a ZIP is the project package, prepared whole by the backend (CUB-01). */
  function startUpload(entries: UploadEntry[]) {
    const plans = entries.filter((entry) => !entry.zip);
    const packages = entries.filter((entry) => entry.zip);
    if (plans.length) uploads.add(plans);
    if (packages.length) void preparePackages(packages.map((entry) => entry.file));
    setChoosingFiles(false);
  }

  async function preparePackages(files: File[]) {
    setPreparing((state) => ({ ...state, pending: [...state.pending, ...files.map((file) => file.name)], error: null }));
    for (const file of files) {
      try {
        const last = await prepare.mutateAsync(file);
        setPreparing((state) => ({ ...state, last }));
      } catch (error) {
        console.error('[expediente] prepare failed', error);
        setPreparing((state) => ({ ...state, error }));
      } finally {
        setPreparing((state) => ({ ...state, pending: removeOnce(state.pending, file.name) }));
      }
    }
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
      label: 'Ver archivo local',
      icon: <FileImage aria-hidden="true" />,
      onSelect: () => setViewingDxf(true),
      title: 'Abrir un DXF de tu computador para verlo (no se sube)',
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
      <PackagePanel projectId={projectId} preparing={preparing} />

      {pages.isError && (
        <ErrorAlert onRetry={() => pages.refetch()}>{errorMessage(pages.error)}</ErrorAlert>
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

      {pages.isSuccess && sheets?.length === 0 && emptyState.kind === 'empty' && (
        <EmptyState icon={<FileStack aria-hidden="true" />}>Este proyecto no tiene planos: sube un PDF, JPG, PNG o DWG, o el ZIP con los antecedentes.</EmptyState>
      )}

      {pages.isSuccess && sheets?.length === 0 && emptyState.kind === 'dxf' && (
        <EmptyState
          icon={<FileStack aria-hidden="true" />}
          action={
            emptyState.dxfs.length > 0 ? (
              <button type="button" className="gw-btn gw-btn--primary" onClick={() => setPreviewDxf(emptyState.dxfs[0])}>
                {emptyState.dxfs.length === 1 ? `Ver ${baseName(emptyState.dxfs[0].path)} en el visor` : 'Ver plano DXF en el visor'}
              </button>
            ) : undefined
          }
        >
          {emptyState.count === 1
            ? 'Este proyecto tiene 1 plano DXF listo en Antecedentes. Los planos DXF se ven en el visor y el agente los lee directo en Cubicación; para medir manualmente por hoja, sube un PDF, JPG, PNG o DWG.'
            : `Este proyecto tiene ${emptyState.count} planos DXF listos en Antecedentes. Los planos DXF se ven en el visor (haz clic en su nombre arriba) y el agente los lee directo en Cubicación; para medir manualmente por hoja, sube un PDF, JPG, PNG o DWG.`}
        </EmptyState>
      )}

      {pages.isSuccess && sheets?.length === 0 && emptyState.kind === 'preparing' && (
        <EmptyState icon={<FileStack aria-hidden="true" />}>
          Los planos del paquete se están preparando. Las hojas aparecerán aquí en cuanto estén listas.
        </EmptyState>
      )}

      {pages.isSuccess && sheets?.length === 0 && emptyState.kind === 'antecedentes' && (
        <EmptyState icon={<FileStack aria-hidden="true" />}>
          Los antecedentes del paquete están listos arriba, pero no tienen hojas de imagen para medir manualmente. Para medir sobre hojas, sube un PDF, JPG, PNG o DWG.
        </EmptyState>
      )}

      {pages.isSuccess && sheets && sheets.length > 0 && (
        <ul className="gw-card gw-list" aria-label="Hojas">
          {sheets.map((page) => (
            <SheetRow key={page.id} projectId={projectId} page={page} />
          ))}
        </ul>
      )}

      {pages.isSuccess && hiddenSupporting.length > 0 && (
        <details className="gw-card gw-list gw-sheets__supporting">
          <summary className="gw-list__row">Páginas de documentos de apoyo ({hiddenSupporting.length})</summary>
          <ul aria-label="Páginas de documentos de apoyo">
            {hiddenSupporting.map((page) => (
              <SheetRow key={page.id} projectId={projectId} page={page} />
            ))}
          </ul>
        </details>
      )}

      {choosingFiles && <UploadDialog onClose={() => setChoosingFiles(false)} onUpload={startUpload} />}
      {viewingDxf && <DxfDialog onClose={() => setViewingDxf(false)} />}
      {previewDxf && (
        <DxfPreviewDialog
          name={baseName(previewDxf.path)}
          src={`/api/projects/${encodeURIComponent(projectId)}/study/documents/${encodeURIComponent(previewDxf.document_id)}/content`}
          onClose={() => setPreviewDxf(null)}
        />
      )}
    </>
  );
}

const removeOnce = (names: string[], name: string) => {
  const at = names.indexOf(name);
  return at < 0 ? names : [...names.slice(0, at), ...names.slice(at + 1)];
};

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

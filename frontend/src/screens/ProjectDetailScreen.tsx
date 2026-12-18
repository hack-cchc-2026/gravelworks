import { ChevronLeft, ChevronRight, FileStack } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, type Page } from '../api';
import { usePages, useProject } from '../api/queries';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import './screens.css';

const STATUS_LABEL: Record<Page['status'], string> = {
  pending: 'Procesando',
  ready: 'Lista',
  failed: 'Con error',
};

/** Project with its sheets. The upload flow is added by FE-03. */
export function ProjectDetailScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const pages = usePages(projectId);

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
      </div>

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
          {pages.data.map((page) =>
            page.status === 'ready' ? (
              <li key={page.id}>
                <Link to={paths.page(projectId, page.id)} className="gw-list__row gw-list__row--link">
                  <span className="gw-muted gw-num">{page.page_number}</span>
                  <span className="gw-list__title">{page.name}</span>
                  <span className="gw-badge">{page.scale ? 'Con escala' : 'Sin escala'}</span>
                  <ChevronRight aria-hidden="true" />
                </Link>
              </li>
            ) : (
              <li key={page.id} className="gw-list__row">
                <span className="gw-muted gw-num">{page.page_number}</span>
                <span className="gw-list__title gw-muted">{page.name}</span>
                <span className="gw-badge">{STATUS_LABEL[page.status]}</span>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { queryKeys } from '../api/queries';
import { paths } from '../app/paths';
import './screens.css';

/**
 * Editor of one sheet: conditions on the left, the plan in the middle.
 * This is the frame only; the viewer (FE-04), the scale (FE-05), the conditions
 * panel (FE-06) and the tools (FE-07, FE-08) mount inside it.
 */
export function PageEditorScreen() {
  const { projectId = '', pageId = '' } = useParams();
  const api = useApi();
  const page = useQuery({ queryKey: queryKeys.page(pageId), queryFn: () => api.getPage(pageId) });

  return (
    <div className="gw-editor">
      <div className="gw-editor__bar">
        <Link to={paths.project(projectId)} className="gw-btn gw-btn--ghost">
          <ChevronLeft aria-hidden="true" />
          Hojas
        </Link>
        <strong>{page.data?.name}</strong>
        {page.data && !page.data.scale && <span className="gw-badge">Sin escala</span>}
      </div>
      <aside className="gw-editor__side" aria-label="Partidas" />
      <section className="gw-editor__canvas" aria-label="Plano">
        {page.isError && (
          <div className="gw-alert" role="alert">
            {errorMessage(page.error)}
          </div>
        )}
        {page.isSuccess && (
          <img className="gw-editor__preview" src={api.pageImageUrl(page.data)} alt={`Plano ${page.data.name}`} />
        )}
      </section>
    </div>
  );
}

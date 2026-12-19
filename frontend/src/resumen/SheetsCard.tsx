import { Link } from 'react-router-dom';
import type { Page } from '../api/types';
import { useApi } from '../api/context';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { resumenLinks } from './links';
import { sheetLabel } from './revisions';

/** Thumbnails shown at most, so a project with many sheets does not load every image: the rest is in Hojas. */
export const SHEETS_SHOWN = 8;

/** The plans of the project: thumbnail, code and revision, each opening the editor on that sheet. */
export function SheetsCard({ projectId, sheets }: { projectId: string; sheets: readonly Page[] }) {
  const api = useApi();
  const shown = sheets.slice(0, SHEETS_SHOWN);
  return (
    <section className="gw-card gw-card--pad gw-resumen__card gw-resumen__card--full" aria-label="Planos">
      <div className="gw-resumen__head">
        <h2>Planos</h2>
        <Link to={resumenLinks.hojas(projectId)} className="gw-btn gw-btn--text gw-btn--sm">
          {sheets.length > shown.length ? `Ver las ${sheets.length} hojas` : 'Ver hojas'}
        </Link>
      </div>
      <ul className="gw-resumen__sheets">
        {shown.map((page) => {
          const { code, revision } = sheetLabel(page);
          return (
            <li key={page.id}>
              <Link to={paths.page(projectId, page.id)} className="gw-resumen__sheet" aria-label={`Abrir ${page.name}`}>
                <span className="gw-resumen__thumb">
                  <img src={api.pageImageUrl(page)} alt="" loading="lazy" decoding="async" />
                </span>
                <span className="gw-resumen__sheet-name">
                  <span className="gw-truncate">{code}</span>
                  {revision && <span className="gw-chip">Rev. {revision}</span>}
                </span>
                <span className="gw-muted gw-truncate">{page.scale ? 'Con escala' : 'Sin escala'}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {sheets.length > shown.length && <p className="gw-muted">{plural(sheets.length - shown.length, 'hoja más', 'hojas más')} en Hojas.</p>}
    </section>
  );
}

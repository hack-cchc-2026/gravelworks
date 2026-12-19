import { ArrowLeft, Download, Replace } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, IS_MOCK } from '../../api';
import { useProject } from '../../api/queries';
import { paths } from '../../app/paths';
import { plural } from '../../lib/format';
import { ProjectActions, ProjectFilters, ProjectNote } from '../../project/ProjectLayout';
import { useActionsCollapsed } from '../../project/slots';
import { OverflowMenu, type OverflowMenuItem } from '../../ui/OverflowMenu';
import { downloadCsv } from '../csv';
import { CurrencyToggle } from '../CurrencyToggle';
import { formatMoney } from '../money';
import { usePrices } from '../prices';
import { useItemizado } from '../useItemizado';
import { lineOf, totalsOf } from './compute';
import { buildLicitacionCsv, licitacionFileName } from './exportCsv';
import exampleCsv from './ejemplo.csv?raw';
import { ImportPanel } from './ImportPanel';
import { LicitacionTable } from './LicitacionTable';
import { candidatesOf } from './match';
import { useLicitacion } from './store';
import './licitacion.css';
import { useViewAgent } from '../../assistant/viewAgent/registry';
import { useLicitacionView } from '../../assistant/views/licitacion';

/**
 * The itemizado that the mandante hands out, filled in with what the plan measured: each row is linked to a measured
 * quantity (the app proposes one), gets its price and goes back out as a CSV in the mandante's own columns.
 * Only the body: the project title and tabs belong to the layout around it.
 */
export function LicitacionScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useLicitacionView(projectId));
  const project = useProject(projectId);
  const itemizado = useItemizado(projectId);
  const { prices, currency, setPrice, setCurrency } = usePrices(projectId);
  const { state, replace, setLink, setManualPrice } = useLicitacion(projectId);
  const [replacing, setReplacing] = useState(false);
  const [onlyUnlinked, setOnlyUnlinked] = useState(false);
  const compact = useActionsCollapsed();

  const { rows } = itemizado;
  const candidates = useMemo(() => candidatesOf(rows), [rows]);
  const itemsByKey = useMemo(() => new Map(rows.map((row) => [row.key, row])), [rows]);

  const lines = useMemo(() => (state ? state.rows.map((row) => lineOf(row, state, itemsByKey, prices)) : []), [state, itemsByKey, prices]);
  const totals = totalsOf(lines);
  const shown = onlyUnlinked ? lines.filter((line) => !line.row.title && line.unlinked) : lines;

  function load(next: NonNullable<typeof state>) {
    replace(next);
    setReplacing(false);
    setOnlyUnlinked(false);
  }

  function download() {
    if (!state) return;
    downloadCsv(buildLicitacionCsv(state, lines, currency), licitacionFileName(project.data?.name));
  }

  const loaded = state !== null && !replacing;
  const replaceItem: OverflowMenuItem = { label: 'Cargar otro itemizado', icon: <Replace aria-hidden="true" />, onSelect: () => setReplacing(true) };

  return (
    <div className="gw-licitacion">
      <ProjectActions
        compactItems={[
          { label: 'Volver al itemizado', icon: <ArrowLeft aria-hidden="true" />, to: paths.itemizado(projectId) },
          loaded && { label: 'Descargar CSV', icon: <Download aria-hidden="true" />, onSelect: download },
          loaded && replaceItem,
        ]}
      >
        <Link to={paths.itemizado(projectId)} className="gw-btn gw-btn--text">
          <ArrowLeft aria-hidden="true" />
          Volver al itemizado
        </Link>
        {loaded && (
          <>
            <CurrencyToggle currency={currency} onChange={setCurrency} />
            <button type="button" className="gw-btn" onClick={download}>
              <Download aria-hidden="true" />
              Descargar CSV
            </button>
            <OverflowMenu items={[replaceItem]} />
          </>
        )}
      </ProjectActions>

      {compact && loaded && <CurrencyToggle currency={currency} onChange={setCurrency} inBody />}

      {state !== null && !replacing && !itemizado.isLoading && (
        <ProjectNote>
          <span>{totals.unlinked > 0 ? plural(totals.unlinked, 'fila sin enlazar', 'filas sin enlazar') : `Costo directo ${formatMoney(totals.directCost, currency)}`}</span>
        </ProjectNote>
      )}

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {(state === null || replacing) && (
        <ImportPanel
          candidates={candidates}
          loading={itemizado.isLoading}
          example={IS_MOCK ? exampleCsv : undefined}
          onLoad={load}
          onCancel={state ? () => setReplacing(false) : undefined}
        />
      )}

      {state !== null && !replacing && (
        <>
          <div className="gw-licitacion__bar">
            <p className="gw-licitacion__summary" aria-live="polite">
              <strong className="gw-num">
                {totals.linked} de {totals.priced}
              </strong>{' '}
              filas enlazadas
            </p>
          </div>
          <ProjectFilters>
            <label className="gw-licitacion__check">
              <input type="checkbox" checked={onlyUnlinked} onChange={(event) => setOnlyUnlinked(event.target.checked)} />
              Solo sin enlazar
            </label>
          </ProjectFilters>

          {itemizado.isLoading ? (
            <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando las cantidades">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
            </div>
          ) : onlyUnlinked && shown.length === 0 ? (
            <div className="gw-card gw-empty gw-empty--compact">
              <div>
                <h2>Todo está enlazado</h2>
                <p className="gw-muted">No queda ninguna fila sin enlazar.</p>
              </div>
            </div>
          ) : (
            <LicitacionTable
              lines={shown}
              candidates={candidates}
              currency={currency}
              totals={totals}
              filtered={onlyUnlinked}
              onLink={setLink}
              onItemPrice={(line, value) => line.linked && setPrice(line.linked.conditionId, line.linked.qkey, value)}
              onManualPrice={setManualPrice}
            />
          )}
        </>
      )}
    </div>
  );
}

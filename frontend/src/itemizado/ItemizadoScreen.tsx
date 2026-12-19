import { ClipboardList, Download, ListChecks } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { KIND_LABEL } from '../conditions/catalog';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { ProjectActions } from '../project/ProjectLayout';
import { useActionsCollapsed } from '../project/slots';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { formatQuantityValue } from '../lib/quantities';
import { CurrencyToggle } from './CurrencyToggle';
import { buildCsv, downloadCsv, itemizadoFileName } from './csv';
import './itemizado.css';
import { CURRENCY_LABEL, formatMoney, type Currency } from './money';
import { PriceInput } from './PriceInput';
import { usePrices } from './prices';
import { subtotalOf, summarize, type ItemRow } from './rows';
import { sheetChipLabel } from './sheetLabel';
import { useItemizado } from './useItemizado';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useItemizadoView } from '../assistant/views/itemizado';

/**
 * Itemizado of the project: one row per quantity of each condition, its unit price, its subtotal and, at the foot,
 * the direct cost. A row that is not fully measured is shown as pending and adds nothing; nothing is ever guessed.
 */
export function ItemizadoScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useItemizadoView(projectId));
  const project = useProject(projectId);
  const itemizado = useItemizado(projectId);
  const { prices, currency, setPrice, setCurrency } = usePrices(projectId);
  const { rows } = itemizado;
  const summary = summarize(rows, prices);
  const unit = CURRENCY_LABEL[currency];
  const compact = useActionsCollapsed();

  function download() {
    downloadCsv(buildCsv({ rows, prices, currency }), itemizadoFileName(project.data?.name));
  }

  const more: OverflowMenuItem[] = [
    {
      label: 'Itemizado de la licitación',
      icon: <ClipboardList aria-hidden="true" />,
      title: 'Completar el itemizado que entrega el mandante',
      to: paths.licitacion(projectId),
    },
  ];

  return (
    <>
      <ProjectActions
        compactItems={[
          { label: 'Descargar', icon: <Download aria-hidden="true" />, title: 'Descargar el itemizado en CSV', disabled: rows.length === 0, onSelect: download },
          ...more,
        ]}
      >
        <CurrencyToggle currency={currency} onChange={setCurrency} />
        <button type="button" className="gw-btn" onClick={download} disabled={rows.length === 0} title="Descargar el itemizado en CSV">
          <Download aria-hidden="true" />
          Descargar
        </button>
        <OverflowMenu items={more} />
      </ProjectActions>

      {compact && rows.length > 0 && <CurrencyToggle currency={currency} onChange={setCurrency} inBody />}

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {itemizado.isLoading && (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando el itemizado">
          {[0, 1, 2].map((i) => (
            <div key={i} className="gw-list__row">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: `${60 - i * 12}%` }} />
            </div>
          ))}
        </div>
      )}

      {!itemizado.isLoading && itemizado.error === null && rows.length === 0 && (
        <div className="gw-card gw-empty">
          <ListChecks aria-hidden="true" />
          <div>
            <h2>Todavía no hay partidas</h2>
            <p className="gw-muted">Crea partidas y mide en el plano: aquí aparecen con su cantidad para ponerles precio.</p>
          </div>
          <Link to={paths.project(projectId)} className="gw-btn">
            Ver hojas
          </Link>
        </div>
      )}

      {rows.length > 0 && (
        <div className="gw-card gw-itemizado">
          <div className="gw-itemizado__scroll gw-itemizado__scroll--page" role="region" aria-label="Tabla del itemizado" tabIndex={0}>
            <table className="gw-itemizado__table gw-itemizado__table--compact">
              <thead>
                <tr>
                  <th scope="col" className="gw-itemizado__name">
                    Partida
                  </th>
                  <th scope="col" className="gw-itemizado__fit">
                    Tipo
                  </th>
                  <th scope="col" className="gw-itemizado__fit">
                    Unidad
                  </th>
                  <th scope="col" className="gw-itemizado__num gw-itemizado__fit">
                    Cantidad
                  </th>
                  <th scope="col">
                    Hojas
                  </th>
                  <th scope="col" className="gw-itemizado__num gw-itemizado__fit">
                    Precio unitario ({unit})
                  </th>
                  <th scope="col" className="gw-itemizado__num gw-itemizado__subtotal-col">
                    Subtotal ({unit})
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <ItemRowView
                    key={row.key}
                    row={row}
                    projectId={projectId}
                    price={prices[row.key]}
                    subtotal={subtotalOf(row, prices)}
                    currency={currency}
                    onPrice={(value) => setPrice(row.conditionId, row.qkey, value)}
                    showQuantityName={rows.filter((other) => other.conditionId === row.conditionId).length > 1}
                  />
                ))}
              </tbody>
              <tfoot>
                <tr className="gw-itemizado__total-row">
                  <th scope="row" colSpan={6}>
                    Costo directo
                  </th>
                  <td className="gw-itemizado__num gw-itemizado__total">{formatMoney(summary.directCost, currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

type ItemRowViewProps = {
  row: ItemRow;
  projectId: string;
  price: number | undefined;
  subtotal: number | null;
  currency: Currency;
  onPrice: (value: number | null) => void;
  showQuantityName: boolean;
};

function ItemRowView({ row, projectId, price, subtotal, currency, onPrice, showQuantityName }: ItemRowViewProps) {
  const pending = row.pending !== null;
  return (
    <tr className={pending ? 'gw-itemizado__row is-pending' : 'gw-itemizado__row'}>
      <th scope="row" className="gw-itemizado__name">
        <div className="gw-itemizado__cell">
          <span className="gw-itemizado__title">
            <span className="gw-swatch" style={{ '--swatch': row.color } as CSSProperties} aria-hidden="true" />
            <span>
              {row.name}
              {showQuantityName && <span className="gw-muted gw-itemizado__quantity-name"> · {row.quantityName}</span>}
            </span>
          </span>
          {pending && <span className="gw-badge gw-badge--warning gw-itemizado__pending">{row.pending}</span>}
        </div>
      </th>
      <td className="gw-itemizado__fit">{KIND_LABEL[row.kind]}</td>
      <td className="gw-itemizado__fit">{UOM_LABEL[row.uom] ?? row.uom}</td>
      <td className="gw-itemizado__num gw-itemizado__fit">{formatQuantityValue(row.value, row.uom)}</td>
      <td>
        {row.sheets.length === 0 ? (
          <span className="gw-muted">—</span>
        ) : (
          <span className="gw-itemizado__sheets">
            {row.sheets.map((sheet) => (
              <Link
                key={sheet.id}
                to={paths.pageEvidence(projectId, sheet.id, row.conditionId)}
                className="gw-chip gw-itemizado__sheet"
                title={sheet.name}
                aria-label={`Abrir ${sheet.name} con la partida ${row.name}`}
              >
                {sheetChipLabel(sheet.name)}
              </Link>
            ))}
          </span>
        )}
      </td>
      <td className="gw-itemizado__num gw-itemizado__fit">
        <PriceInput label={`Precio unitario de ${row.name}${showQuantityName ? `, ${row.quantityName}` : ''}`} value={price} onChange={onPrice} />
      </td>
      <td className="gw-itemizado__num">
        {pending ? (
          <span className="gw-muted">—</span>
        ) : subtotal === null ? (
          <span className="gw-muted">Sin precio</span>
        ) : (
          formatMoney(subtotal, currency)
        )}
      </td>
    </tr>
  );
}

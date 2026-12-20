import { ClipboardList, Download, ListChecks } from 'lucide-react';
import { Fragment, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { DisciplineFilter, type DisciplineChoice } from '../capas/DisciplineFilter';
import { DISCIPLINE_LABEL } from '../capas/disciplines';
import { disciplineOfRow, groupByDiscipline } from '../capas/porEspecialidad';
import { useSheetLayers } from '../capas/useCapasView';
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
import { EstudioItemizado } from './EstudioItemizado';
import { useBudget, useItems } from '../propuesta/queries';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useItemizadoView } from '../assistant/views/itemizado';
import { EmptyState } from '../ui/EmptyState';
import { ErrorAlert } from '../ui/ErrorAlert';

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
  const { sheets } = useSheetLayers(projectId);
  const [choice, setChoice] = useState<DisciplineChoice>('todas');
  const groups = groupByDiscipline(itemizado.rows, (row) => disciplineOfRow(row, sheets));
  const present = groups.flatMap((group) => (group.discipline ? [group.discipline] : []));
  // A specialty that no longer has rows (its sheet changed) is not a filter any more: back to all.
  const rows = choice === 'todas' ? itemizado.rows : itemizado.rows.filter((row) => disciplineOfRow(row, sheets) === choice);
  const shownGroups = choice === 'todas' && groups.length > 1 ? groupByDiscipline(rows, (row) => disciplineOfRow(row, sheets)) : [{ discipline: null, items: rows, flat: true }];
  const summary = summarize(rows, prices);
  const unit = CURRENCY_LABEL[currency];
  const compact = useActionsCollapsed();
  const studyItems = useItems(projectId);
  const budget = useBudget(projectId);
  const [source, setSource] = useState<'licitacion' | 'mediciones'>('licitacion');
  const hasStudy = (studyItems.data?.length ?? 0) > 0;
  const sourceToggle = hasStudy && itemizado.rows.length > 0 && (
    <div className="gw-segmented" role="group" aria-label="Qué itemizado mostrar">
      <button type="button" aria-pressed={source === 'licitacion'} onClick={() => setSource('licitacion')}>
        Licitación
      </button>
      <button type="button" aria-pressed={source === 'mediciones'} onClick={() => setSource('mediciones')}>
        Mediciones manuales
      </button>
    </div>
  );

  // A project with the itemizado of a tender (imported from its package) shows that itemizado as the backend values
  // it. The rows of the manual takeoff stay one click away when the project also has them.
  if (hasStudy && studyItems.data && source === 'licitacion') {
    return (
      <>
        {sourceToggle}
        {budget.error !== null && <ErrorAlert onRetry={() => void budget.refetch()}>{errorMessage(budget.error)}</ErrorAlert>}
        {budget.isLoading ? (
          <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando el presupuesto">
            <div className="gw-list__row">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
            </div>
          </div>
        ) : (
          <EstudioItemizado projectId={projectId} items={studyItems.data} budget={budget.data ?? null} />
        )}
      </>
    );
  }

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
        <CurrencyToggle projectId={projectId} currency={currency} onChange={setCurrency} />
        <button type="button" className="gw-btn" onClick={download} disabled={rows.length === 0} title="Descargar el itemizado en CSV">
          <Download aria-hidden="true" />
          Descargar
        </button>
        <OverflowMenu items={more} />
      </ProjectActions>

      {sourceToggle}

      {compact && rows.length > 0 && <CurrencyToggle projectId={projectId} currency={currency} onChange={setCurrency} inBody />}

      {itemizado.rows.length > 0 && <DisciplineFilter options={present} value={choice === 'todas' || present.includes(choice) ? choice : 'todas'} onChange={setChoice} />}

      {itemizado.error !== null && (
        <ErrorAlert onRetry={itemizado.refetch}>{errorMessage(itemizado.error)}</ErrorAlert>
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
        <EmptyState
          icon={<ListChecks aria-hidden="true" />}
          action={
            <Link to={paths.project(projectId)} className="gw-btn">
              Ver hojas
            </Link>
          }
        >
          Todavía no hay partidas.
        </EmptyState>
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
                {shownGroups.map((group) => (
                  <Fragment key={group.discipline ?? 'sin'}>
                    {!('flat' in group) && (
                      <tr className="gw-itemizado__group">
                        <th scope="colgroup" colSpan={7}>
                          {group.discipline ? DISCIPLINE_LABEL[group.discipline] : 'Sin hoja medida'} · {group.items.length} {group.items.length === 1 ? 'partida' : 'partidas'}
                        </th>
                      </tr>
                    )}
                    {group.items.map((row) => (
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
                  </Fragment>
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

import { ClipboardList, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { paths } from '../app/paths';
import { formatAmount, formatMoney, parsePrice, priceToText, type Currency } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { summarize } from '../itemizado/rows';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { AMOUNT_ERROR, PERCENT_ERROR } from '../presupuesto/amounts';
import { formatPercent } from '../presupuesto/summary';
import { ProjectActions } from '../project/ProjectLayout';
import { addRow, loadTemplate, patchRow, removeRow, setUseDetail } from './actions';
import { GastoNumber, type ParsedOptional } from './GastoNumber';
import {
  computeGastos,
  GASTO_GROUPS,
  GASTO_UNITS,
  gastosProgress,
  isGastoUnit,
  MAX_MONTHS,
  rowAmount,
  type GastoRow,
  type GastoUnit,
} from './model';
import { useGastos } from './store';
import { EXAMPLE_LABEL, TEMPLATE_MONTHS, templateRows } from './template';
import './gastos.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useGastosView } from '../assistant/views/gastos';

const makeId = () => crypto.randomUUID();

const parseQuantity = (text: string): ParsedOptional => {
  const parsed = parsePrice(text);
  return parsed.ok ? { ok: true, value: parsed.value ?? 0 } : { ok: false };
};
const parseMonths = (text: string): ParsedOptional => {
  const parsed = parsePrice(text);
  return parsed.ok && (parsed.value ?? 0) <= MAX_MONTHS ? { ok: true, value: parsed.value ?? 0 } : { ok: false };
};
const parseMoney = (text: string): ParsedOptional => parsePrice(text);
const parseShare = (text: string): ParsedOptional => {
  const parsed = parsePrice(text);
  return parsed.ok && (parsed.value ?? 0) <= 100 ? parsed : { ok: false };
};

const PRICE_LABEL: Record<GastoUnit, string> = { mes: 'Precio por mes', gl: 'Precio global', '%': '% del costo directo' };

/**
 * Gastos generales of the work, one row at a time: staff, site set-up, guarantees and insurance, tests and the share of
 * the head office. The total gives the share of the direct cost; with the switch on, the offer of Presupuesto takes it
 * instead of the flat percentage. The screen has no head of its own: the project layout puts the title and tabs around it.
 */
export function GastosScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useGastosView(projectId));
  const itemizado = useItemizado(projectId);
  const { prices, currency, setCurrency } = usePrices(projectId);
  const { state, update } = useGastos(projectId);
  const [asking, setAsking] = useState(false);

  const directCost = summarize(itemizado.rows, prices).directCost;
  const totals = computeGastos(state.rows, directCost, currency);
  const progress = gastosProgress(state.rows);
  const months = TEMPLATE_MONTHS;
  const needsQuestion = state.rows.length > 0 || currency !== 'CLP';

  function applyTemplate(mode: 'append' | 'replace') {
    // The template is in pesos; the itemizado keeps one currency for all its prices.
    if (currency !== 'CLP') setCurrency('CLP');
    update((current) => loadTemplate(current, templateRows(makeId), mode));
    setAsking(false);
  }

  function askForTemplate() {
    if (needsQuestion) setAsking(true);
    else applyTemplate('append');
  }

  return (
    <div className="gw-gastos">
      <ProjectActions
        compactItems={[
          { label: 'Cargar plantilla', icon: <ClipboardList aria-hidden="true" />, title: 'Carga las filas típicas de una obra, con valores de ejemplo', onSelect: askForTemplate },
          { label: 'Ver Presupuesto', title: 'Ir al presupuesto donde entran los gastos generales', to: paths.presupuesto(projectId) },
        ]}
      >
        <button type="button" className={state.rows.length === 0 ? 'gw-btn gw-btn--primary' : 'gw-btn'} onClick={askForTemplate} title="Carga las filas típicas de una obra, con valores de ejemplo">
          <ClipboardList aria-hidden="true" />
          Cargar plantilla
        </button>
      </ProjectActions>

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {asking && (
        <section className="gw-alert gw-alert--info gw-gastos__ask" aria-label="Cargar la plantilla">
          <p>
            {state.rows.length > 0
              ? `Ya tienes ${plural(state.rows.length, 'fila', 'filas')}. ¿Qué hago con la plantilla?`
              : 'La plantilla está en pesos.'}
            {currency !== 'CLP' && ' El presupuesto pasa a $, porque los valores de ejemplo están en pesos.'}
          </p>
          <div className="gw-gastos__ask-actions">
            {state.rows.length > 0 ? (
              <>
                <button type="button" className="gw-btn" onClick={() => applyTemplate('append')}>
                  Agregar al final
                </button>
                <button type="button" className="gw-btn gw-btn--danger" onClick={() => applyTemplate('replace')}>
                  Reemplazar todo
                </button>
              </>
            ) : (
              <button type="button" className="gw-btn gw-btn--primary" onClick={() => applyTemplate('append')}>
                Cargar la plantilla
              </button>
            )}
            <button type="button" className="gw-btn gw-btn--text" onClick={() => setAsking(false)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      <SummaryCard
        total={totals.total}
        percent={totals.percent}
        currency={currency}
        directCost={directCost}
        progress={progress}
        useDetail={state.useDetail}
        onUseDetail={(value) => update((current) => setUseDetail(current, value))}
        projectId={projectId}
      />

      {state.rows.length === 0 && (
        <div className="gw-card gw-empty">
          <ClipboardList aria-hidden="true" />
          <div>
            <h2>Todavía no hay gastos generales</h2>
            <p className="gw-muted">
              Carga la plantilla para partir de las filas típicas de una obra, o agrega las tuyas en cada grupo. Mientras no uses el detalle, el presupuesto sigue con su porcentaje plano.
            </p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary" onClick={askForTemplate}>
            Cargar plantilla
          </button>
        </div>
      )}

      {GASTO_GROUPS.map((group) => {
        const rows = state.rows.filter((row) => row.group === group.id);
        const subtotal = totals.byGroup.find((entry) => entry.group === group.id);
        if (rows.length === 0 && state.rows.length === 0) return null;
        return (
          <section key={group.id} className="gw-card gw-gastos__group" aria-label={group.label}>
            <header className="gw-gastos__group-head">
              <div>
                <h2 className="gw-gastos__group-title">{group.label}</h2>
                <p className="gw-muted gw-gastos__group-hint">{group.hint}</p>
              </div>
              {subtotal && subtotal.priced > 0 && <strong className="gw-num gw-gastos__subtotal">{formatMoney(subtotal.total, currency)}</strong>}
            </header>
            {rows.length > 0 && (
              <ul className="gw-gastos__rows">
                {rows.map((row) => (
                  <li key={row.id}>
                    <RowEditor
                      row={row}
                      currency={currency}
                      amount={rowAmount(row, directCost, currency)}
                      noDirectCost={directCost <= 0}
                      onChange={(patch) => update((current) => patchRow(current, row.id, patch))}
                      onRemove={() => update((current) => removeRow(current, row.id))}
                      defaultMonths={months}
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="gw-gastos__group-foot">
              <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => update((current) => addRow(current, group.id, makeId(), months))}>
                <Plus aria-hidden="true" />
                Agregar fila en {group.label.toLowerCase()}
              </button>
            </div>
          </section>
        );
      })}

      {state.rows.length > 0 && (
        <p className="gw-muted gw-gastos__notes">
          Las filas por mes multiplican cantidad, plazo y precio. Las filas en % se toman del costo directo ({formatMoney(directCost, currency)}), nunca del total de la oferta. Una fila sin
          precio no suma; no se cuenta como cero.
        </p>
      )}
    </div>
  );
}

type SummaryProps = {
  total: number;
  percent: number | null;
  currency: Currency;
  directCost: number;
  progress: ReturnType<typeof gastosProgress>;
  useDetail: boolean;
  onUseDetail: (value: boolean) => void;
  projectId: string;
};

function SummaryCard({ total, percent, currency, directCost, progress, useDetail, onUseDetail, projectId }: SummaryProps) {
  const applied = useDetail && percent !== null;
  const progressText =
    progress.count === 0
      ? 'Sin filas'
      : `${progress.priced} de ${plural(progress.count, 'fila tiene', 'filas tienen')} precio`;
  return (
    <section className="gw-card gw-card--pad gw-gastos__summary" aria-label="Resumen de los gastos generales">
      <div className="gw-gastos__stat">
        <span className="gw-gastos__stat-label">Total de gastos generales</span>
        <strong className="gw-num gw-gastos__stat-value">{progress.priced > 0 ? formatMoney(total, currency) : '—'}</strong>
        <span className="gw-muted">{progress.partial && progress.priced > 0 ? 'Total parcial: falta el precio de alguna fila.' : 'Sin IVA'}</span>
      </div>
      <div className="gw-gastos__stat">
        <span className="gw-gastos__stat-label">Sobre el costo directo</span>
        <strong className="gw-num gw-gastos__stat-value">{percent === null ? '—' : formatPercent(percent)}</strong>
        <span className="gw-muted">{directCost > 0 ? `Costo directo ${formatMoney(directCost, currency)}` : 'Falta el costo directo: pon precio a las partidas.'}</span>
      </div>
      <div className="gw-gastos__stat">
        <span className="gw-gastos__stat-label">Avance</span>
        <strong className="gw-num gw-gastos__stat-value">
          {progress.count === 0 ? '—' : `${progress.priced} de ${progress.count}`}
          {progress.count > 0 && progress.partial && <span className="gw-badge gw-badge--warning gw-gastos__partial">Parcial</span>}
        </strong>
        <span className="gw-muted">{progressText}</span>
        {progress.examples > 0 && <span className="gw-muted">{plural(progress.examples, 'fila sigue', 'filas siguen')} con valores de ejemplo.</span>}
      </div>
      <div className="gw-field gw-gastos__switch-field">
        <label className="gw-gastos__switch">
          <input type="checkbox" role="switch" checked={useDetail} onChange={(event) => onUseDetail(event.target.checked)} />
          Usar el detalle de GG en el presupuesto
        </label>
        <span className="gw-hint" aria-live="polite">
          {!useDetail && 'El presupuesto usa el porcentaje plano de gastos generales. Enciéndelo para que lo tome de este detalle.'}
          {useDetail && applied && (
            <>
              GG detallado: {formatPercent(percent)}. El presupuesto lo usa en vez del plano; <Link to={paths.presupuesto(projectId)}>míralo en Presupuesto</Link>.
            </>
          )}
          {useDetail && !applied && 'Todavía no se puede calcular el porcentaje (falta el costo directo o el precio de las filas), así que el presupuesto sigue con el plano.'}
        </span>
      </div>
    </section>
  );
}

type RowEditorProps = {
  row: GastoRow;
  currency: Currency;
  amount: number | null;
  noDirectCost: boolean;
  defaultMonths: number;
  onChange: (patch: Partial<Omit<GastoRow, 'id' | 'example'>>) => void;
  onRemove: () => void;
};

function RowEditor({ row, currency, amount, noDirectCost, defaultMonths, onChange, onRemove }: RowEditorProps) {
  const name = row.name.trim() === '' ? 'fila nueva' : row.name;
  const perMonth = row.unit === 'mes';
  const share = row.unit === '%';
  return (
    <div className={row.example ? 'gw-gastos__row is-example' : 'gw-gastos__row'}>
      <div className="gw-gastos__cell gw-gastos__cell--name">
        <input
          type="text"
          className="gw-input gw-input--sm"
          aria-label={`Nombre de ${name}`}
          placeholder="Nombre de la fila"
          value={row.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        {row.example && <span className="gw-badge gw-badge--outline gw-gastos__example">{EXAMPLE_LABEL}</span>}
      </div>
      <div className="gw-gastos__cell">
        <span className="gw-gastos__cell-label">Cantidad</span>
        <GastoNumber label={`Cantidad de ${name}`} value={row.quantity} parse={parseQuantity} format={priceToText} error={AMOUNT_ERROR} onChange={(value) => onChange({ quantity: value ?? 0 })} />
      </div>
      <div className="gw-gastos__cell">
        <span className="gw-gastos__cell-label">Unidad</span>
        <select
          className="gw-select gw-input--sm"
          aria-label={`Unidad de ${name}`}
          value={row.unit}
          onChange={(event) => {
            const unit = event.target.value;
            if (!isGastoUnit(unit)) return;
            onChange({ unit, months: unit === 'mes' && row.months <= 0 ? defaultMonths : row.months });
          }}
        >
          {GASTO_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </select>
      </div>
      <div className="gw-gastos__cell">
        <span className="gw-gastos__cell-label">Plazo (meses)</span>
        {perMonth ? (
          <GastoNumber label={`Plazo en meses de ${name}`} value={row.months} parse={parseMonths} format={priceToText} error={`Escribe de 0 a ${MAX_MONTHS} meses.`} onChange={(value) => onChange({ months: value ?? 0 })} />
        ) : (
          <span className="gw-muted gw-gastos__na" aria-label={`El plazo no cuenta en ${name}`}>
            —
          </span>
        )}
      </div>
      <div className="gw-gastos__cell">
        <span className="gw-gastos__cell-label">{PRICE_LABEL[row.unit]}</span>
        <GastoNumber
          label={`${PRICE_LABEL[row.unit]} de ${name}`}
          value={row.price}
          parse={share ? parseShare : parseMoney}
          format={priceToText}
          error={share ? PERCENT_ERROR : AMOUNT_ERROR}
          placeholder="Sin precio"
          onChange={(value) => onChange({ price: value })}
        />
      </div>
      <div className="gw-gastos__cell gw-gastos__cell--amount">
        <span className="gw-gastos__cell-label">Monto</span>
        <span className="gw-num gw-gastos__amount">
          {amount !== null ? formatAmount(amount, currency) : <span className="gw-muted">{row.price !== null && share && noDirectCost ? 'Falta costo directo' : 'Sin precio'}</span>}
        </span>
      </div>
      <button type="button" className="gw-icon-btn gw-icon-btn--sm gw-gastos__remove" aria-label={`Quitar ${name}`} title="Quitar la fila" onClick={onRemove}>
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  );
}

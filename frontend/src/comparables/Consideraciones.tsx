import { AlertTriangle } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatMoney, type Currency } from '../itemizado/money';
import { formatPercent } from '../presupuesto/summary';
import { Sources } from './Sources';
import { fromPesos, INSUFFICIENT_LABEL, type Considerations, type Metric } from './similar';

type Props = {
  considerations: Considerations;
  /** The percentages of the current presupuesto. */
  gg: number;
  utilidades: number;
  /** Net of the presupuesto over the m² of «Tu proyecto», in the currency of the project. `null` without m² or without prices. */
  costPerM2: number | null;
  /** Rows left out of the direct cost: the cost per m² of the presupuesto is partial while there are any. */
  missingRows: number;
  hasArea: boolean;
  currency: Currency;
  ufToday: number;
};

const months = (value: number) => `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(value)} meses`;

type Row = {
  key: string;
  title: string;
  current: ReactNode;
  metric: Metric | null;
  empty: string;
  show: (value: number) => string;
  raw: (value: number, scaled: number) => string;
  /** Value of the presupuesto to check against the range, when it has one. */
  check: number | null;
  sourceLabel: string;
};

/** The typical gastos generales, utilidades, plazo and cost per m² of the similar works, against the current presupuesto. */
export function Consideraciones({ considerations, gg, utilidades, costPerM2, missingRows, hasArea, currency, ufToday }: Props) {
  const money = (pesos: number) => formatMoney(fromPesos(pesos, currency, ufToday), currency);
  const rows: Row[] = [
    {
      key: 'gg',
      title: 'Gastos generales',
      current: formatPercent(gg),
      metric: considerations.gg,
      empty: INSUFFICIENT_LABEL,
      show: formatPercent,
      raw: (value) => formatPercent(value),
      check: gg,
      sourceLabel: 'Fuentes: % de gastos generales de cada obra',
    },
    {
      key: 'utilidades',
      title: 'Utilidades',
      current: formatPercent(utilidades),
      metric: considerations.utilidades,
      empty: INSUFFICIENT_LABEL,
      show: formatPercent,
      raw: (value) => formatPercent(value),
      check: utilidades,
      sourceLabel: 'Fuentes: % de utilidades de cada obra',
    },
    {
      key: 'plazo',
      title: 'Plazo esperado',
      current: <span className="gw-muted">El presupuesto no define plazo</span>,
      metric: considerations.plazoMeses,
      empty: hasArea ? INSUFFICIENT_LABEL : 'Define los m² de tu proyecto para estimar el plazo.',
      show: months,
      raw: (value, scaled) => `${months(value)} → ${months(scaled)}`,
      check: null,
      sourceLabel: 'Fuentes: plazo de cada obra → ajustado a tus m²',
    },
    {
      key: 'm2',
      title: 'Costo por m² construido',
      current: costPerM2 === null ? <span className="gw-muted">Sin m² o sin precios</span> : formatMoney(costPerM2, currency),
      metric: considerations.costoPorM2,
      empty: INSUFFICIENT_LABEL,
      show: money,
      raw: (value) => `${formatMoney(value, 'UF')}/m²`,
      check: costPerM2 === null ? null : currency === 'CLP' ? costPerM2 : costPerM2 * ufToday,
      sourceLabel: 'Fuentes: neto en UF por m² de cada obra, en pesos de hoy',
    },
  ];

  return (
    <ul className="gw-comp__list">
      {rows.map((row) => {
        const metric = row.metric;
        // The cost per m² is compared in pesos; the percentages in their own unit.
        const outside = metric !== null && row.check !== null && (row.check < metric.min || row.check > metric.max);
        const value = (amount: number) => (row.key === 'm2' ? money(amount) : row.show(amount));
        return (
          <li key={row.key} className="gw-comp__item">
            <div className="gw-comp__item-head">
              <h4>{row.title}</h4>
            </div>
            {metric === null ? (
              <p className="gw-comp__none">
                <strong>{row.empty}</strong>
              </p>
            ) : (
              <>
                <dl className="gw-comp__figures">
                  <div>
                    <dt>Tu presupuesto</dt>
                    <dd className="gw-num">{row.current}</dd>
                  </div>
                  <div>
                    <dt>Típico</dt>
                    <dd className="gw-num gw-comp__strong">{value(metric.value)}</dd>
                    <dd className="gw-muted gw-comp__small">
                      Rango {value(metric.min)} a {value(metric.max)}
                    </dd>
                  </div>
                  <div>
                    <dt>Obras</dt>
                    <dd className="gw-num">{metric.n}</dd>
                  </div>
                </dl>
                {outside && (
                  <p className="gw-comp__flag" role="note">
                    <AlertTriangle aria-hidden="true" /> {row.title} del presupuesto queda fuera del rango de las obras similares.
                  </p>
                )}
                {row.key === 'm2' && costPerM2 !== null && missingRows > 0 && (
                  <p className="gw-muted gw-comp__small">El presupuesto es parcial (faltan {missingRows} filas por incluir): su costo por m² real será mayor.</p>
                )}
                <Sources
                  label={row.sourceLabel}
                  items={metric.sources.map((source) => ({
                    code: source.project.code,
                    name: source.project.name,
                    value: row.raw(source.raw, source.value),
                  }))}
                />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

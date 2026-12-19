import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { formatMoney, type Currency } from '../itemizado/money';
import type { Prices } from '../itemizado/prices';
import type { ItemRow } from '../itemizado/rows';
import { apuTotal, priceSource, type Apu, type ApuMap } from '../presupuesto/apu';
import { rowTitle } from '../presupuesto/csv';
import { formatPercent } from '../presupuesto/summary';
import { SAMPLE_LABEL, type BaseProject } from './base';
import { Sources } from './Sources';
import {
  apuFromEstimate,
  checkRange,
  differencePercent,
  estimateUnitPrice,
  fromPesos,
  planUse,
  toPesos,
  type EngineOptions,
  type Target,
  type UnitPriceEstimate,
} from './similar';

type Props = {
  rows: readonly ItemRow[];
  target: Target;
  base: readonly BaseProject[];
  options: EngineOptions;
  ufToday: number;
  currency: Currency;
  prices: Prices;
  apus: ApuMap;
  makeId: () => string;
  /** Writes the APU of the row, and its price when `writePrice` says so. */
  onUse: (row: ItemRow, apu: Apu, writePrice: boolean) => void;
};

const SOURCE_LABEL = { apu: 'Del APU', manual: 'Escrito a mano', diverged: 'Escrito a mano, distinto del APU', unapplied: 'Sin aplicar', none: 'Sin precio' } as const;

/** The partidas of the project, each with the price the similar works suggest. */
export function PartidasComparadas({ rows, target, base, options, ufToday, currency, prices, apus, makeId, onUse }: Props) {
  const [asking, setAsking] = useState<string | null>(null);
  const [applied, setApplied] = useState<string | null>(null);
  const money = (pesos: number) => formatMoney(fromPesos(pesos, currency, ufToday), currency);

  if (rows.length === 0) return <p className="gw-muted">Todavía no hay partidas para comparar.</p>;

  return (
    <ul className="gw-comp__list">
      {rows.map((row) => {
        const estimate = estimateUnitPrice(row, target, base, options);
        const price = prices[row.key];
        const title = rowTitle(row, rows);
        return (
          <li key={row.key} className="gw-comp__item">
            <div className="gw-comp__item-head">
              <h4>{title}</h4>
              <span className="gw-muted">{UOM_LABEL[row.uom] ?? row.uom}</span>
            </div>
            {estimate.status === 'insufficient' ? (
              <p className="gw-comp__none">
                <strong>{estimate.label}</strong>
                <span className="gw-muted">
                  {estimate.found === 1 ? ' Solo 1 obra tiene esta partida.' : ' Hace falta que 2 obras similares tengan esta partida.'} No se inventa un precio.
                </span>
              </p>
            ) : (
              <Estimated
                title={title}
                estimate={estimate}
                price={price}
                apu={apus[row.key]}
                currency={currency}
                ufToday={ufToday}
                money={money}
                asking={asking === row.key}
                applied={applied === row.key}
                onAsk={() => {
                  setApplied(null);
                  setAsking(row.key);
                }}
                onCancel={() => setAsking(null)}
                onConfirm={(writePrice) => {
                  onUse(row, apuFromEstimate(estimate, currency, makeId), writePrice);
                  setAsking(null);
                  setApplied(row.key);
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

type EstimatedProps = {
  title: string;
  estimate: UnitPriceEstimate;
  price: number | undefined;
  apu: Apu | undefined;
  currency: Currency;
  ufToday: number;
  money: (pesos: number) => string;
  asking: boolean;
  applied: boolean;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: (writePrice: boolean) => void;
};

function Estimated({ title, estimate, price, apu, currency, ufToday, money, asking, applied, onAsk, onCancel, onConfirm }: EstimatedProps) {
  const pricePesos = price === undefined ? null : toPesos(price, currency, ufToday);
  const diff = pricePesos === null ? null : differencePercent(pricePesos, estimate.median);
  const range = pricePesos === null ? null : checkRange(pricePesos, estimate);
  const source = priceSource(apu, price, currency);
  const near = estimate.closest.source;
  return (
    <>
      <dl className="gw-comp__figures">
        <div>
          <dt>Precio actual</dt>
          <dd className="gw-num">{price === undefined ? <span className="gw-muted">Sin precio</span> : formatMoney(price, currency)}</dd>
          {price !== undefined && <dd className="gw-muted gw-comp__small">{SOURCE_LABEL[source]}</dd>}
        </div>
        <div>
          <dt>Estimado</dt>
          <dd className="gw-num gw-comp__strong">{money(estimate.median)}</dd>
          <dd className="gw-muted gw-comp__small">
            Rango {money(estimate.min)} a {money(estimate.max)}
          </dd>
        </div>
        <div>
          <dt>Diferencia</dt>
          <dd className="gw-num">{diff === null ? <span className="gw-muted">Sin precio</span> : `${diff > 0 ? '+' : ''}${formatPercent(diff)}`}</dd>
          <dd className="gw-muted gw-comp__small">Con {estimate.n} obras</dd>
        </div>
      </dl>

      {range === 'above' && (
        <p className="gw-comp__flag" role="note">
          <AlertTriangle aria-hidden="true" /> Tu precio está sobre el rango de las obras similares.
        </p>
      )}
      {range === 'below' && (
        <p className="gw-comp__flag" role="note">
          <AlertTriangle aria-hidden="true" /> Tu precio está bajo el rango de las obras similares.
        </p>
      )}
      {range === 'inside' && (
        <p className="gw-comp__ok">
          <CheckCircle2 aria-hidden="true" /> Tu precio está dentro del rango.
        </p>
      )}

      <Sources
        label={`Fuentes (${SAMPLE_LABEL.toLowerCase()})`}
        items={estimate.sources.map((item) => ({ code: item.project.code, name: item.project.name, value: money(item.priceToday) }))}
      />
      <details className="gw-comp__calc">
        <summary>Ver el cálculo</summary>
        <div className="gw-comp__scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Obra</th>
                <th scope="col">Cierre</th>
                <th scope="col" className="gw-comp__r">UF de esa fecha</th>
                <th scope="col" className="gw-comp__r">Precio de entonces</th>
                <th scope="col" className="gw-comp__r">Precio de hoy</th>
                <th scope="col" className="gw-comp__r">Peso</th>
              </tr>
            </thead>
            <tbody>
              {estimate.sources.map((item) => (
                <tr key={item.project.id}>
                  <th scope="row">
                    {item.project.code} · {item.partida.name}
                  </th>
                  <td>{item.project.closeYear}</td>
                  <td className="gw-comp__r gw-num">{formatMoney(item.project.uf, 'CLP')}</td>
                  <td className="gw-comp__r gw-num">{formatMoney(item.priceThen, 'CLP')}</td>
                  <td className="gw-comp__r gw-num">{formatMoney(item.priceToday, 'CLP')}</td>
                  <td className="gw-comp__r gw-num">{item.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="gw-muted gw-comp__small">
          Precio de hoy = precio de entonces × UF de hoy ({formatMoney(ufToday, 'CLP')}) ÷ UF de esa fecha. Reajusta por UF, no por un índice de costos de la construcción. El estimado es la
          mediana de los precios de hoy, ponderada por el puntaje de cada obra.
        </p>
      </details>

      {!asking && (
        <div className="gw-comp__actions">
          <button type="button" className="gw-btn gw-btn--sm" onClick={onAsk} aria-label={`Usar este APU en ${title}`}>
            Usar este APU
          </button>
          <span className="gw-muted gw-comp__small">
            El de {near.project.code}, la obra más parecida ({near.score} puntos), reajustado a hoy: {money(estimate.closest.total)}.
          </span>
        </div>
      )}
      {asking && <UseQuestion title={title} estimate={estimate} price={price} apu={apu} currency={currency} source={source} onCancel={onCancel} onConfirm={onConfirm} />}
      {applied && !asking && (
        <p className="gw-comp__ok" role="status">
          <CheckCircle2 aria-hidden="true" /> Listo: la partida quedó con el APU de {near.project.code}. Revísalo en «Editar APU».
        </p>
      )}
    </>
  );
}

type QuestionProps = {
  title: string;
  estimate: UnitPriceEstimate;
  price: number | undefined;
  apu: Apu | undefined;
  currency: Currency;
  source: ReturnType<typeof priceSource>;
  onCancel: () => void;
  onConfirm: (writePrice: boolean) => void;
};

/** Asks before writing an APU over the partida; a price typed by hand is kept unless the person says to replace it. */
function UseQuestion({ title, estimate, price, apu, currency, source, onCancel, onConfirm }: QuestionProps) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
    useEffect(() => cancelRef.current?.focus(), []);
  const total = apuTotal(apuFromEstimate(estimate, currency, () => 'preview'), currency);
  const plan = planUse(source, null);
  const near = estimate.closest.source;
  return (
    <div
      role="alertdialog"
      aria-label={`Usar este APU en ${title}`}
      aria-describedby={id}
      className="gw-comp__confirm"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <div id={id}>
        <p>
          Se escribe el APU de {near.project.code} ({near.project.name}), reajustado a hoy. Su total es {formatMoney(total, currency)} por unidad. Queda con el origen «Comparado con {estimate.n} obras
          similares (datos de ejemplo)».
        </p>
        {apu && <p>Reemplaza el APU que tiene hoy esta partida.</p>}
        {plan.asksAboutPrice && price !== undefined && (
          <p className="gw-comp__warn">
            Esta partida tiene un precio escrito a mano: {formatMoney(price, currency)}. Se queda como está, salvo que elijas cambiarlo por {formatMoney(total, currency)}.
          </p>
        )}
        {!plan.asksAboutPrice && <p>El precio de la partida pasa a {formatMoney(total, currency)}.</p>}
      </div>
      <div className="gw-comp__confirm-actions">
        <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={onCancel}>
          Cancelar
        </button>
        {plan.asksAboutPrice ? (
          <>
            <button
              type="button"
              className="gw-btn gw-btn--sm"
              onClick={() => {
                onConfirm(planUse(source, 'keep').writePrice);
              }}
            >
              Usar el APU y mantener mi precio
            </button>
            <button
              type="button"
              className="gw-btn gw-btn--sm gw-btn--danger-solid"
              onClick={() => {
                onConfirm(planUse(source, 'replace').writePrice);
              }}
            >
              Usar el APU y cambiar mi precio
            </button>
          </>
        ) : (
          <button type="button" className="gw-btn gw-btn--sm gw-btn--primary" onClick={() => onConfirm(plan.writePrice)}>
            Usar este APU
          </button>
        )}
      </div>
    </div>
  );
}

import { Info, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useEstructuraView } from '../assistant/views/estructura';
import { paths } from '../app/paths';
import { ConfirmPrompt } from '../cotizaciones/ConfirmAction';
import '../cotizaciones/cotizaciones.css';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { ELEMENT_LABEL } from '../materiales/elements';
import { useMateriales } from '../materiales/store';
import {
  ASSUMPTION_GROUPS,
  ASSUMPTIONS,
  DISCLAIMER,
  CONCRETE_GRADES,
  DEFAULT_ASSUMPTIONS,
  fcOf,
  GROUP_LABEL,
  resolveAssumptions,
  STEEL,
  type AssumptionDef,
  type ConcreteGrade,
  type Origin,
} from './assumptions';
import { ESTIMATE_SOURCE, estimateLines } from './estimates';
import './estructura.css';
import type { Use } from './formulas';
import { useLevels } from '../vista3d/building/store';
import { buildingStoreys, DEFAULT_FLOOR_HEIGHT, measuredTotals } from './measured';
import { NumberField } from './NumberField';
import { predesign, SEISMIC_ZONES, SOIL_TYPES, type SeismicZone, type SoilType } from './predesign';
import { useStructure } from './store';


const ORIGIN_BADGE: Record<Origin, string> = { Norma: 'gw-badge gw-badge--success', 'Regla práctica': 'gw-badge gw-badge--info', Supuesto: 'gw-badge gw-badge--warning' };

const formatters = new Map<number, Intl.NumberFormat>();
function fmt(value: number, decimals = 2): string {
  let found = formatters.get(decimals);
  if (!found) {
    found = new Intl.NumberFormat('es-CL', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(decimals, found);
  }
  return found.format(Math.abs(value) < 0.005 ? 0 : value);
}

const unitLabel = (unit: string) => (unit === 'x' ? '×' : unit);

/**
 * Estructura: a pre-design of the structure to estimate the concrete and steel that the plans do not give. It starts
 * from what is measured, writes every assumption on screen with where it comes from, and takes the result to
 * Materiales as estimate lines. It does not design anything.
 */
export function EstructuraScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useEstructuraView(projectId));
  const itemizado = useItemizado(projectId);
  const materiales = useMateriales(projectId);
  const { state, update, setAssumption } = useStructure(projectId);
  const building = buildingStoreys(useLevels(projectId).levels);
  const [asking, setAsking] = useState(false);
  const [added, setAdded] = useState<number | null>(null);

  const loaded = !itemizado.isLoading && itemizado.error === null;
  const measured = measuredTotals(itemizado.rows, materiales.elements);
  const levels = state.levels ?? building.count ?? 1;
  const floorHeight = state.floorHeight ?? building.floorHeight ?? DEFAULT_FLOOR_HEIGHT;
  const slabArea = state.slabArea ?? measured.slabArea ?? 0;
  const wallLength = state.wallLength ?? measured.wallLength ?? 0;
  const assumptions = resolveAssumptions(state.assumptions);
  const result = predesign({ ...state, levels, floorHeight, slabArea, wallLength }, state.assumptions);
  const lines = estimateLines(result, state.grade);
  const previous = materiales.estimates.filter((estimate) => estimate.source === ESTIMATE_SOURCE).length;
  const empty = result.total.concrete <= 0;

  function add() {
    materiales.setEstimates(ESTIMATE_SOURCE, lines);
    setAdded(lines.length);
    setAsking(false);
  }

  return (
    <div className="gw-est">
      <div className="gw-alert gw-alert--info" role="note">
        <Info aria-hidden="true" />
        <span>{DISCLAIMER}</span>
      </div>

      {itemizado.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(itemizado.error)}</span>
          <button type="button" className="gw-btn" onClick={itemizado.refetch}>
            Reintentar
          </button>
        </div>
      )}

      <section className="gw-card gw-est__card" aria-labelledby="gw-est-inputs-title">
        <div className="gw-card__head">
          <h2 id="gw-est-inputs-title">Entradas</h2>
        </div>
        <div className="gw-est__fields">
          <div className="gw-est__field">
            <span className="gw-label">Niveles</span>
            <NumberField label="Niveles" optional value={levels} onChange={(value) => update({ levels: value === null ? null : Math.round(value) })} integer min={1} max={60} />
            <p className="gw-est__hint gw-muted">{state.levels !== null ? 'Lo escribiste tú.' : building.count !== null ? 'Del edificio en 3D.' : 'Por defecto 1 nivel.'}</p>
          </div>
          <div className="gw-est__field">
            <span className="gw-label">Altura de piso</span>
            <NumberField label="Altura de piso" optional value={floorHeight} onChange={(value) => update({ floorHeight: value })} min={0.5} max={10} suffix="m" />
            <p className="gw-est__hint gw-muted">{state.floorHeight !== null ? 'Lo escribiste tú.' : building.floorHeight !== null ? 'Con las cotas del edificio.' : 'Por defecto 2,34 m.'}</p>
          </div>
          <div className="gw-est__field">
            <span className="gw-label">m² de losa (todos los niveles)</span>
            <NumberField
              label="m² de losa"
              value={state.slabArea ?? measured.slabArea}
              optional
              onChange={(value) => update({ slabArea: value })}
              suffix="m²"
              placeholder="Escríbelo"
            />
            <MeasuredHint loaded={loaded} measured={measured.slabArea} custom={state.slabArea !== null} noun="losas medidas" onReset={() => update({ slabArea: null })} />
          </div>
          <div className="gw-est__field">
            <span className="gw-label">Metros de muro (todos los niveles)</span>
            <NumberField
              label="Metros de muro"
              value={state.wallLength ?? measured.wallLength}
              optional
              onChange={(value) => update({ wallLength: value })}
              suffix="m"
              placeholder="Escríbelo"
            />
            <MeasuredHint loaded={loaded} measured={measured.wallLength} custom={state.wallLength !== null} noun="muros medidos" onReset={() => update({ wallLength: null })} />
          </div>
          <div className="gw-est__field">
            <span className="gw-label">Luz típica entre apoyos</span>
            <NumberField label="Luz típica" value={state.span} onChange={(value) => update({ span: value ?? 4 })} min={1} max={15} suffix="m" />
            <p className="gw-est__hint gw-muted" title="Define el espesor de losa, las vigas y el área tributaria de los pilares. Es un supuesto.">Define losa, vigas y pilares. Supuesto.</p>
          </div>
          <div className="gw-est__field">
            <label className="gw-label" htmlFor="gw-est-use">
              Uso
            </label>
            <select id="gw-est-use" className="gw-select gw-input--sm" value={state.use} onChange={(event) => update({ use: event.target.value as Use })}>
              <option value="vivienda">Vivienda</option>
              <option value="oficina">Oficina</option>
            </select>
            <p className="gw-est__hint gw-muted" title="Sobrecarga de uso según NCh1537; el detalle está en los supuestos.">Sobrecarga: {fmt(result.loads.live, 1)} kPa.</p>
          </div>
          <div className="gw-est__field">
            <label className="gw-label" htmlFor="gw-est-zone">
              Zona sísmica
            </label>
            <select id="gw-est-zone" className="gw-select gw-input--sm" value={state.zone} onChange={(event) => update({ zone: Number(event.target.value) as SeismicZone })}>
              {SEISMIC_ZONES.map((zone) => (
                <option key={zone} value={zone}>
                  Zona {zone}
                </option>
              ))}
            </select>
          </div>
          <div className="gw-est__field">
            <label className="gw-label" htmlFor="gw-est-soil">
              Tipo de suelo
            </label>
            <select id="gw-est-soil" className="gw-select gw-input--sm" value={state.soil} onChange={(event) => update({ soil: event.target.value as SoilType })}>
              {SOIL_TYPES.map((soil) => (
                <option key={soil} value={soil}>
                  Suelo {soil}
                </option>
              ))}
            </select>
          </div>
          <div className="gw-est__field">
            <span className="gw-label">Tensión admisible del suelo</span>
            <NumberField label="Tensión admisible del suelo" value={state.soilStress} onChange={(value) => update({ soilStress: value ?? 200 })} min={20} max={2000} suffix="kPa" />
            <p className="gw-est__hint gw-muted" title="Por defecto 200 kPa (2 kgf/cm², supuesto). Usa el valor del estudio de mecánica de suelos.">Por defecto 200 kPa. Usa tu estudio de suelos.</p>
          </div>
          <div className="gw-est__field">
            <label className="gw-label" htmlFor="gw-est-grade">
              Grado de hormigón
            </label>
            <select id="gw-est-grade" className="gw-select gw-input--sm" value={state.grade} onChange={(event) => update({ grade: event.target.value as ConcreteGrade })}>
              {CONCRETE_GRADES.map((grade) => (
                <option key={grade} value={grade}>
                  {grade}
                </option>
              ))}
            </select>
            <p className="gw-est__hint gw-muted" title={`Se toma f'c = ${fcOf(state.grade)} MPa (supuesto: confirma con la especificación).`}>f&apos;c = {fcOf(state.grade)} MPa. Confirma con la especificación.</p>
          </div>
          <div className="gw-est__field">
            <span className="gw-label">Acero</span>
            <p className="gw-est__hint">
              {STEEL.name} <span className={ORIGIN_BADGE[STEEL.origin]}>{STEEL.origin}</span>
            </p>
            <p className="gw-est__hint gw-muted" title={STEEL.help}>Fluencia {STEEL.fy} MPa (NCh204).</p>
          </div>
          <div className="gw-est__field">
            <span className="gw-label">Pilares por nivel</span>
            <NumberField
              label="Pilares por nivel"
              value={state.columns ?? result.columnsPerLevel}
              optional
              integer
              onChange={(value) => update({ columns: value })}
              placeholder="Calculado"
            />
            <p className="gw-est__hint gw-muted" title="Calculado por área tributaria: el piso que los muros no cargan, entre el área de cada pilar.">
              {state.columns === null
                ? 'Calculado por área tributaria.'
                : 'Lo escribiste tú. Vacíalo para calcular.'}
            </p>
          </div>
        </div>
      </section>

      <section className="gw-card gw-est__card" aria-labelledby="gw-est-loads-title">
        <div className="gw-card__head">
          <h2 id="gw-est-loads-title">Cargas por m² de losa</h2>
        </div>
        <dl className="gw-est__loads">
          <div>
            <dt>Peso propio (e = {fmt(result.slabThickness)} m)</dt>
            <dd>{fmt(result.loads.selfWeight)} kPa</dd>
          </div>
          <div>
            <dt>Terminaciones</dt>
            <dd>{fmt(result.loads.finishes)} kPa</dd>
          </div>
          <div>
            <dt>Sobrecarga de uso</dt>
            <dd>{fmt(result.loads.live)} kPa</dd>
          </div>
          <div>
            <dt>Total de servicio</dt>
            <dd>{fmt(result.loads.service)} kPa</dd>
          </div>
        </dl>
        <p className="gw-est__note gw-muted">Cargas de servicio, sin sismo ni viento.</p>
      </section>

      <section className="gw-card gw-est__card" aria-labelledby="gw-est-result-title">
        <div className="gw-card__head">
          <h2 id="gw-est-result-title">Cantidades por elemento</h2>
          {!asking && (
            <button type="button" className="gw-btn gw-btn--primary" onClick={() => setAsking(true)} disabled={empty} title={empty ? 'Escribe los m² de losa o los metros de muro' : undefined}>
              Agregar a Materiales
            </button>
          )}
        </div>
        {asking && (
          <div className="gw-est__confirm">
            <ConfirmPrompt
              dialogLabel="Agregar las cantidades a Materiales"
              message={`Se agregan ${plural(lines.length, 'línea', 'líneas')} a Materiales, marcadas «Predimensionado». Las líneas medidas no cambian.${
                previous > 0 ? ` Reemplazan las ${previous} que agregaste antes.` : ''
              }`}
              confirmLabel="Agregar"
              tone="primary"
              onConfirm={add}
              onCancel={() => setAsking(false)}
            />
          </div>
        )}
        {added !== null && !asking && (
          <p className="gw-est__done" role="status">
            Agregaste {plural(added, 'línea', 'líneas')} a Materiales. <Link to={paths.materiales(projectId)}>Ver Materiales</Link>
          </p>
        )}
        {empty ? (
          <div className="gw-empty gw-empty--compact">
            <div>
              <h3>Faltan los metros</h3>
              <p className="gw-muted">Escribe los m² de losa o los metros de muro para estimar las cantidades.</p>
            </div>
          </div>
        ) : (
          <div className="gw-est__scroll" role="region" aria-label="Tabla de cantidades" tabIndex={0}>
            <table className="gw-est__table">
              <thead>
                <tr>
                  <th scope="col">Elemento</th>
                  <th scope="col">Dimensiones</th>
                  <th scope="col" className="gw-est__num">
                    Hormigón (m³)
                  </th>
                  <th scope="col" className="gw-est__num">
                    Acero (kg)
                  </th>
                  <th scope="col" className="gw-est__num">
                    Moldaje (m²)
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.elements.map((item) => (
                  <tr key={item.element}>
                    <th scope="row">{ELEMENT_LABEL[item.element]}</th>
                    <td>
                      <ul className="gw-est__detail gw-muted">
                        {item.detail.map((text) => (
                          <li key={text}>{text}</li>
                        ))}
                      </ul>
                    </td>
                    <td className="gw-est__num">{fmt(item.concrete)}</td>
                    <td className="gw-est__num">{fmt(item.steel, 0)}</td>
                    <td className="gw-est__num">{fmt(item.formwork)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="gw-est__total">
                  <th scope="row">Total</th>
                  <td />
                  <td className="gw-est__num">{fmt(result.total.concrete)}</td>
                  <td className="gw-est__num">{fmt(result.total.steel, 0)}</td>
                  <td className="gw-est__num">{fmt(result.total.formwork)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="gw-est__note gw-muted">
          Acero {STEEL.name}, hormigón {state.grade}. {DISCLAIMER}
        </p>
      </section>

      <section className="gw-card gw-est__card" aria-labelledby="gw-est-assumptions-title">
        <div className="gw-card__head">
          <h2 id="gw-est-assumptions-title">Supuestos</h2>
        </div>
        <div className="gw-est__scroll" role="region" aria-label="Tabla de supuestos" tabIndex={0}>
          <table className="gw-est__table gw-est__table--dense">
            <thead>
              <tr>
                <th scope="col">Supuesto</th>
                <th scope="col">Valor</th>
                <th scope="col">Origen</th>
              </tr>
            </thead>
            {ASSUMPTION_GROUPS.map((group) => (
              <tbody key={group}>
                <tr className="gw-est__group">
                  <th scope="colgroup" colSpan={3}>
                    {GROUP_LABEL[group]}
                  </th>
                </tr>
                {ASSUMPTIONS.filter((item) => item.group === group).map((item) => (
                  <AssumptionRow key={item.key} item={item} value={assumptions[item.key]} changed={state.assumptions[item.key] !== undefined} onChange={(value) => setAssumption(item.key, value)} />
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>
    </div>
  );
}

type MeasuredHintProps = { loaded: boolean; measured: number | null; custom: boolean; noun: string; onReset: () => void };

/** Says where a prefilled number comes from, and lets the person go back to the measured one. */
function MeasuredHint({ loaded, measured, custom, noun, onReset }: MeasuredHintProps) {
  if (!loaded) return <p className="gw-est__hint gw-muted">Leyendo lo medido.</p>;
  if (measured === null) return <p className="gw-est__hint gw-muted">No hay {noun} en el itemizado: escribe el valor.</p>;
  if (!custom) return <p className="gw-est__hint gw-muted">Medido en el itemizado.</p>;
  return (
    <p className="gw-est__hint gw-muted">
      Escribiste otro valor.{' '}
      <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={onReset}>
        Usar lo medido
      </button>
    </p>
  );
}

type AssumptionRowProps = { item: AssumptionDef; value: number; changed: boolean; onChange: (value: number | null) => void };

function AssumptionRow({ item, value, changed, onChange }: AssumptionRowProps) {
  return (
    <tr>
      <th scope="row">
        <span>{item.label}</span>
        <span className="gw-est__help gw-muted">{item.help}</span>
      </th>
      <td>
        <div className="gw-est__number-row">
          <NumberField label={item.label} value={value} onChange={(next) => onChange(next === null || next === DEFAULT_ASSUMPTIONS[item.key] ? null : next)} suffix={unitLabel(item.unit)} min={item.key === 'wallOpeningsPct' ? 0 : 0.01} max={item.key === 'wallOpeningsPct' ? 90 : undefined} />
          {changed && (
            <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Restablecer ${item.label}`} title={`Restablecer a ${fmt(DEFAULT_ASSUMPTIONS[item.key], 2)}`} onClick={() => onChange(null)}>
              <RotateCcw aria-hidden="true" />
            </button>
          )}
        </div>
      </td>
      <td className="gw-est__origin">
        <span className={ORIGIN_BADGE[item.origin]}>{item.origin}</span>
      </td>
    </tr>
  );
}

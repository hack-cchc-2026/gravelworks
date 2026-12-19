import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, type ReactNode } from 'react';
import { CURRENCY_LABEL, formatMoney, parsePrice, priceToText } from '../itemizado/money';
import { usePrices } from '../itemizado/prices';
import { summarize, type ItemRow } from '../itemizado/rows';
import { useItemizado } from '../itemizado/useItemizado';
import { parseAmount, AMOUNT_ERROR, type ParsedNumber } from '../presupuesto/amounts';
import { priceFromApu, type Apu } from '../presupuesto/apu';
import { NumberInput } from '../presupuesto/NumberInput';
import { useApus, usePresupuestoSettings } from '../presupuesto/stores';
import { missingRows, pricePerArea, summarizeOffer } from '../presupuesto/summary';
import { PROJECT_TYPE_LABEL, PROJECT_TYPES, REGIONS, SAMPLE_BASE, SAMPLE_LABEL, type BaseProject } from './base';
import { Consideraciones } from './Consideraciones';
import { ObrasSimilares } from './ObrasSimilares';
import { PartidasComparadas } from './PartidasComparadas';
import { DEFAULT_UF_TODAY, MIN_COMPARABLES, MIN_SCORE, projectConsiderations, similarProjects } from './similar';
import { effectiveTarget, suggestTarget, useTargetSettings } from './target';
import './comparables.css';

const makeId = () => crypto.randomUUID();

type Props = {
  projectId: string;
  projectName: string | undefined;
  /** Area measured on the slab or raft of the project, to suggest the m². `null` when there is none. */
  area: number | null;
  onClose: () => void;
  /** The works to compare with. The example base unless a test brings its own. */
  base?: readonly BaseProject[];
};

/** Whole number of floors: 1 or more. An empty field is "not defined". */
function parseFloors(text: string): ParsedNumber {
  const parsed = parsePrice(text);
  if (!parsed.ok) return { ok: false };
  if (parsed.value === null) return { ok: true, value: 0 };
  return Number.isInteger(parsed.value) && parsed.value >= 1 ? { ok: true, value: parsed.value } : { ok: false };
}

const FLOORS_ERROR = 'Escribe un número entero de 1 o más.';

const shown = (value: number) => (value > 0 ? priceToText(value) : '');

/**
 * «Comparar con proyectos similares»: compares the partidas and the percentages of the presupuesto with a base of
 * finished works (all example data). It reads and writes the same stores as the screen, so a price or an APU written
 * here is the one the Presupuesto and the Itemizado show.
 */
export function CompararPanel({ projectId, projectName, area, onClose, base = SAMPLE_BASE }: Props) {
  const titleId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const itemizado = useItemizado(projectId);
  const { prices, currency, setPrice } = usePrices(projectId);
  const { apus, setApu } = useApus(projectId);
  const { settings } = usePresupuestoSettings(projectId);
  const stored = useTargetSettings(projectId);
  const rows = itemizado.rows;

  useEffect(() => {
    const previous = document.activeElement;
    headingRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const suggestions = suggestTarget({ name: projectName, area });
  const { target, suggested } = effectiveTarget(stored.settings, suggestions);
  const ufToday = stored.settings.ufToday ?? DEFAULT_UF_TODAY;
  const options = useMemo(() => ({ ufToday }), [ufToday]);
  const similar = useMemo(() => similarProjects(target, base, options), [target, base, options]);
  const considerations = useMemo(() => projectConsiderations(target, base, options), [target, base, options]);
  const usable = similar.filter((item) => item.score >= MIN_SCORE).length;

  const summary = summarize(rows, prices);
  const offer = summarizeOffer(summary.directCost, settings, currency);
  const costPerM2 = summary.directCost > 0 ? pricePerArea(offer.neto, target.areaM2, currency) : null;

  function use(row: ItemRow, apu: Apu, writePrice: boolean) {
    setApu(row.key, apu);
    const wanted = priceFromApu(apu, currency);
    if (writePrice && wanted !== undefined) setPrice(row.conditionId, row.qkey, wanted);
  }

  return (
    <section
      className="gw-card gw-comp"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <header className="gw-comp__head">
        <div>
          <h2 id={titleId} ref={headingRef} tabIndex={-1}>
            Comparar con proyectos similares
          </h2>
          <p className="gw-muted">
            Estima precios unitarios y otras consideraciones con obras anteriores parecidas a la tuya. Es una cuenta con reglas a la vista, sin inteligencia artificial: cada número muestra de
            qué obras sale.
          </p>
        </div>
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar la comparación" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>

      <div className="gw-alert gw-alert--info gw-comp__sample" role="note">
        <span>
          <strong>{SAMPLE_LABEL}.</strong> Las {base.length} obras, sus precios y sus UF están inventados para mostrar la función. No son de proyectos ni de estudios reales: no los uses para
          ofertar.
        </span>
      </div>

      <section className="gw-comp__section" aria-label="Tu proyecto">
        <h3>Tu proyecto</h3>
        <div className="gw-comp__target">
          <Field label="Tipo de obra" suggested={suggested.type}>
            {(id) => (
              <select id={id} className="gw-select gw-input--sm" value={target.type ?? ''} onChange={(event) => stored.update({ type: PROJECT_TYPES.find((type) => type === event.target.value) ?? null })}>
                <option value="">Sin definir</option>
                {PROJECT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {PROJECT_TYPE_LABEL[type]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field bare label="m² construidos" suggested={suggested.areaM2} hint={suggested.areaM2 ? 'Del área medida de la losa o el radier.' : undefined}>
            {() => <NumberInput label="m² construidos" value={target.areaM2 ?? 0} parse={parseAmount} format={shown} error={AMOUNT_ERROR} onChange={(value) => stored.update({ areaM2: value > 0 ? value : null })} />}
          </Field>
          <Field bare label="Pisos" suggested={false}>
            {() => <NumberInput label="Pisos" value={target.floors ?? 0} parse={parseFloors} format={shown} error={FLOORS_ERROR} onChange={(value) => stored.update({ floors: value > 0 ? value : null })} />}
          </Field>
          <Field label="Región" suggested={false}>
            {(id) => (
              <select id={id} className="gw-select gw-input--sm" value={target.region ?? ''} onChange={(event) => stored.update({ region: REGIONS.find((region) => region === event.target.value) ?? null })}>
                <option value="">Sin definir</option>
                {REGIONS.map((region) => (
                  <option key={region} value={region}>
                    {region}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field bare label="UF de hoy" suggested={false} hint={stored.settings.ufToday === null ? `Valor de ejemplo (${formatMoney(DEFAULT_UF_TODAY, 'CLP')}): escribe el de hoy.` : undefined}>
            {() => (
              <NumberInput
                label="UF de hoy"
                value={ufToday}
                parse={parseAmount}
                format={shown}
                error={AMOUNT_ERROR}
                onChange={(value) => stored.update({ ufToday: value > 0 ? value : null })}
              />
            )}
          </Field>
        </div>
        <p className="gw-muted gw-comp__small">
          Se guardan en este navegador, por proyecto. Lo que no defines no cuenta en el puntaje: los otros factores se reparten sus puntos.
        </p>
      </section>

      <section className="gw-comp__section" aria-label="Obras similares">
        <h3>Obras similares</h3>
        <p className="gw-muted gw-comp__small">
          Puntaje de 0 a 100 por tipo (30), m² (25), pisos (15), región (15) y antigüedad (15). Con menos de {MIN_SCORE} puntos una obra no se usa. Hay {usable} {usable === 1 ? 'obra' : 'obras'} que sirven;
          hacen falta {MIN_COMPARABLES} para estimar.
        </p>
        <ObrasSimilares items={similar} minScore={MIN_SCORE} />
      </section>

      <section className="gw-comp__section" aria-label="Partidas">
        <h3>Partidas</h3>
        <p className="gw-muted gw-comp__small">
          Precios en {CURRENCY_LABEL[currency]}, de hoy: cada precio pasado se reajusta por la UF de su fecha. «Usar este APU» siempre pide confirmación y no cambia un precio escrito a mano sin
          preguntar.
        </p>
        <PartidasComparadas rows={rows} target={target} base={base} options={options} ufToday={ufToday} currency={currency} prices={prices} apus={apus} makeId={makeId} onUse={use} />
      </section>

      <section className="gw-comp__section" aria-label="Otras consideraciones">
        <h3>Otras consideraciones</h3>
        <p className="gw-muted gw-comp__small">Lo típico en obras similares, frente a tu presupuesto. El costo por m² es el neto del presupuesto sobre los m² de «Tu proyecto».</p>
        <Consideraciones
          considerations={considerations}
          gg={settings.gg}
          utilidades={settings.utilidades}
          costPerM2={costPerM2}
          missingRows={missingRows(summary)}
          hasArea={target.areaM2 !== null}
          currency={currency}
          ufToday={ufToday}
        />
      </section>
    </section>
  );
}

type FieldProps = {
  label: string;
  suggested: boolean;
  hint?: string;
  /** The field has its own accessible name (a number input): the label is plain text. */
  bare?: boolean;
  children: (id: string) => ReactNode;
};

function Field({ label, suggested, hint, bare = false, children }: FieldProps) {
  const id = useId();
  const Tag = bare ? 'span' : 'label';
  return (
    <div className="gw-comp__field">
      <Tag {...(bare ? {} : { htmlFor: id })} className="gw-comp__label">
        {label}
        {suggested && <span className="gw-badge gw-badge--info">Sugerido</span>}
      </Tag>
      {children(id)}
      {hint && <span className="gw-muted gw-comp__small">{hint}</span>}
    </div>
  );
}

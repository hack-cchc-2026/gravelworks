import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { useApi } from '../api/context';
import { errorMessage } from '../api/errors';
import { isVersionConflict, type AssumptionOut, type AssumptionsPreview, type Schedule } from '../api/supuestos';
import { usePropuestaView } from '../assistant/views/propuesta';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { plural } from '../lib/format';
import { ProjectActions } from '../project/ProjectLayout';
import { decimalText, formatMoney } from '../propuesta/format';
import { budgetKey } from '../propuesta/queries';
import { ErrorAlert } from '../ui/ErrorAlert';
import { assumptionsKey, formatValue, fromField, GROUPS, SPECS, toField, type SupuestoSpec } from './catalog';
import './supuestos.css';

const PREVIEW_DELAY_MS = 250;

const num = (value: string | null | undefined) => (value === null || value === undefined ? null : Number(value));
const months = (value: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(value);
const volume = (value: string | null) => (value === null ? 'sin cantidad' : `${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(Number(value))} m³`);

/** The values that differ from what is saved, so the preview sends only those. */
function changes(draft: Record<string, number>, params: AssumptionOut[]): Record<string, number> {
  return Object.fromEntries(params.filter((p) => draft[p.key] !== undefined && draft[p.key] !== p.value).map((p) => [p.key, draft[p.key]]));
}

/**
 * Supuestos de cubicación of the project: the method's values, editable, saved for this project. The panel at the side
 * shows how the plazo de obra and the partidas in months change before saving; what moves quantities is used by the
 * next cubicación.
 */
export function SupuestosScreen() {
  const { projectId = '' } = useParams();
  const api = useApi();
  const queryClient = useQueryClient();
  // The supuestos feed the budget: the tab keeps the agent of the propuesta.
  useViewAgent(usePropuestaView(projectId));
  const saved = useQuery({ queryKey: assumptionsKey(projectId), queryFn: () => api.supuestos.getAssumptions(projectId) });
  const params = useMemo(() => (saved.data?.parameters ?? []).filter((p) => SPECS[p.key]), [saved.data]);
  const [draft, setDraft] = useState<Record<string, number>>({});
  const pending = changes(draft, params);
  const pendingKey = JSON.stringify(pending);
  const [asked, setAsked] = useState(pendingKey);
  useEffect(() => {
    const timer = setTimeout(() => setAsked(pendingKey), PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pendingKey]);
  const preview = useQuery({
    queryKey: [...assumptionsKey(projectId), 'preview', saved.data?.version ?? 0, asked],
    queryFn: () => api.supuestos.previewAssumptions(projectId, JSON.parse(asked) as Record<string, number>),
    enabled: saved.isSuccess,
    placeholderData: (previous) => previous,
  });
  const save = useMutation({
    mutationFn: () => api.supuestos.saveAssumptions(projectId, saved.data?.version ?? 0, { ...Object.fromEntries(params.map((p) => [p.key, p.value])), ...pending }),
    onSuccess: (out) => {
      queryClient.setQueryData(assumptionsKey(projectId), out);
      setDraft({});
      void queryClient.invalidateQueries({ queryKey: budgetKey(projectId) });
    },
    onError: (cause) => {
      console.error(cause);
      if (isVersionConflict(cause)) void saved.refetch();
    },
  });

  if (saved.isError) return <ErrorAlert onRetry={() => void saved.refetch()}>{errorMessage(saved.error)}</ErrorAlert>;
  if (saved.isPending) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando los supuestos">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '40%' }} />
      </div>
    );
  }

  const changed = Object.keys(pending).length;
  const custom = params.filter((p) => (draft[p.key] ?? p.value) !== p.default).length;
  const nextRun = params.filter((p) => p.effect === 'cubicacion' && pending[p.key] !== undefined).map((p) => SPECS[p.key].label);
  const valueOf = (p: AssumptionOut) => draft[p.key] ?? p.value;
  const set = (key: string, value: number) => setDraft((current) => ({ ...current, [key]: value }));
  const toDefaults = () => setDraft(Object.fromEntries(params.map((p) => [p.key, p.default])));

  return (
    <>
      <ProjectActions
        compactItems={[
          { label: 'Volver al método', icon: <RotateCcw aria-hidden="true" />, disabled: custom === 0, onSelect: toDefaults },
          { label: 'Guardar supuestos', icon: <Save aria-hidden="true" />, disabled: changed === 0 || save.isPending, onSelect: () => save.mutate() },
        ]}
      >
        <button type="button" className="gw-btn gw-btn--text" disabled={custom === 0} onClick={toDefaults}>
          <RotateCcw aria-hidden="true" />
          Volver al método
        </button>
        <button type="button" className="gw-btn gw-btn--primary" disabled={changed === 0 || save.isPending} aria-busy={save.isPending || undefined} onClick={() => save.mutate()}>
          <Save aria-hidden="true" />
          {save.isPending ? 'Guardando' : changed > 0 ? `Guardar ${plural(changed, 'cambio', 'cambios')}` : 'Guardar supuestos'}
        </button>
      </ProjectActions>

      <div className="gw-supuestos">
        <div className="gw-supuestos__params">
          {save.isError && (
            <ErrorAlert small>{isVersionConflict(save.error) ? 'Alguien cambió los supuestos: revisa los valores y vuelve a guardar.' : errorMessage(save.error)}</ErrorAlert>
          )}
          {GROUPS.map((group) => {
            const rows = group.keys.map((key) => params.find((p) => p.key === key)).filter((p): p is AssumptionOut => p !== undefined);
            if (rows.length === 0) return null;
            return (
              <section key={group.id} className="gw-card" aria-label={group.label}>
                <div className="gw-card__head">
                  <h2>{group.label}</h2>
                  {group.id !== 'plazo' && <span className="gw-badge gw-badge--outline">Se aplica en la próxima cubicación</span>}
                </div>
                <ul className="gw-supuestos__list">
                  {rows.map((p) => (
                    <SupuestoRow key={p.key} param={p} spec={SPECS[p.key]} value={valueOf(p)} onChange={(value) => set(p.key, value)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        <aside className="gw-supuestos__impact" aria-label="Impacto de los supuestos">
          <Impact preview={preview.data} loading={preview.isFetching} error={preview.isError ? preview.error : null} changed={changed > 0} nextRun={nextRun} />
        </aside>
      </div>
    </>
  );
}

function SupuestoRow({ param, spec, value, onChange }: { param: AssumptionOut; spec: SupuestoSpec; value: number; onChange: (value: number) => void }) {
  const id = useId();
  const shown = toField(spec, value);
  const [text, setText] = useState<string | null>(null);
  const changed = value !== param.default;
  const min = Math.min(spec.min, value);
  const max = Math.max(spec.max, value);

  function commit() {
    if (text === null) return;
    const parsed = decimalText(text);
    setText(null);
    if (parsed !== null) onChange(fromField(spec, Number(parsed)));
  }

  return (
    <li className="gw-supuestos__row">
      <div className="gw-supuestos__label">
        <label htmlFor={id}>{spec.label}</label>
        <span className="gw-muted gw-num">Método: {formatValue(spec, param.default)}</span>
      </div>
      <input
        type="range"
        className="gw-supuestos__range"
        aria-label={`${spec.label}, deslizar`}
        min={toField(spec, min)}
        max={toField(spec, max)}
        step={spec.display === 'pct' ? spec.step * 100 : spec.step}
        value={shown}
        onChange={(event) => onChange(fromField(spec, Number(event.target.value)))}
      />
      <div className="gw-supuestos__value">
        <input
          id={id}
          className="gw-input gw-input--sm gw-input--num"
          inputMode="decimal"
          value={text ?? String(shown).replace('.', ',')}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commit();
          }}
        />
        <span className="gw-muted gw-supuestos__unit">{spec.display === 'pct' ? '%' : spec.display === 'mult' ? '×' : spec.unit}</span>
        <button
          type="button"
          className="gw-icon-btn gw-icon-btn--sm"
          aria-label={`Volver al método en ${spec.label}`}
          title="Volver al valor del método"
          disabled={!changed}
          onClick={() => onChange(param.default)}
        >
          <RotateCcw aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

const PHASES = [
  { key: 'piles_months', label: 'Pilas' },
  { key: 'excavation_months', label: 'Excavación' },
  { key: 'concrete_months', label: 'Hormigonado' },
  { key: 'finishing_months', label: 'Terminaciones' },
] as const;

function Phases({ schedule }: { schedule: Schedule }) {
  const parts = PHASES.map((phase) => ({ ...phase, months: num(schedule[phase.key]) ?? 0 }));
  const total = parts.reduce((sum, part) => sum + part.months, 0) || 1;
  return (
    <div className="gw-supuestos__phases">
      <div className="gw-supuestos__bar" role="img" aria-label={parts.map((p) => `${p.label} ${months(p.months)} meses`).join(', ')}>
        {parts.map((part, index) => (
          <span key={part.key} className={`gw-supuestos__seg gw-supuestos__seg--${index}`} style={{ '--share': `${(part.months / total) * 100}%` } as CSSProperties} />
        ))}
      </div>
      <dl className="gw-supuestos__legend">
        {parts.map((part, index) => (
          <div key={part.key}>
            <dt>
              <span className={`gw-supuestos__dot gw-supuestos__seg--${index}`} aria-hidden="true" />
              {part.label}
            </dt>
            <dd className="gw-num">{months(part.months)} meses</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Impact({ preview, loading, error, changed, nextRun }: { preview: AssumptionsPreview | undefined; loading: boolean; error: unknown; changed: boolean; nextRun: string[] }) {
  if (error) return <ErrorAlert small>{errorMessage(error)}</ErrorAlert>;
  if (!preview) {
    return (
      <div className="gw-card gw-card--pad" aria-busy="true">
        <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
      </div>
    );
  }
  const { before, after, items, currency } = preview;
  const delta = preview.months_delta ?? 0;
  const costDelta = num(preview.direct_cost_delta);
  return (
    <div className="gw-supuestos__panel" aria-busy={loading || undefined}>
      <section className="gw-card gw-card--pad gw-supuestos__plazo" aria-label="Plazo de obra">
        <p className="gw-supuestos__kicker">Plazo de obra</p>
        <p className="gw-supuestos__months">
          <span className="gw-num">{after.months ?? '—'}</span> meses
          {changed && delta !== 0 && (
            <span className={`gw-badge ${delta > 0 ? 'gw-badge--warning' : 'gw-badge--success'}`}>
              {delta > 0 ? '+' : '−'}
              {Math.abs(delta)} {Math.abs(delta) === 1 ? 'mes' : 'meses'}
            </span>
          )}
        </p>
        {changed && <p className="gw-muted gw-num">Con lo guardado: {before.months ?? '—'} meses</p>}
        <Phases schedule={after} />
        <p className="gw-muted gw-num">
          Excavación {volume(after.excavation_m3)} · Hormigón {volume(after.concrete_m3)}
        </p>
        {after.partial && (
          <div className="gw-alert gw-alert--warning" role="status">
            <span>
              Plazo parcial: {after.pending_codes.length > 0 ? `faltan cantidades en ${after.pending_codes.join(', ')}` : 'falta algún volumen'}.
            </span>
          </div>
        )}
      </section>

      {items.length > 0 && (
        <section className="gw-card gw-card--pad" aria-label="Partidas que dependen del plazo">
          <div className="gw-supuestos__cost-head">
            <h2>Partidas que dependen del plazo</h2>
            {changed && costDelta !== null && costDelta !== 0 && currency && (
              <span className={`gw-badge ${costDelta > 0 ? 'gw-badge--warning' : 'gw-badge--success'}`}>
                {costDelta > 0 ? '+' : '−'}
                {formatMoney(String(Math.abs(costDelta)), currency)}
              </span>
            )}
          </div>
          <table className="gw-supuestos__table">
            <thead>
              <tr>
                <th scope="col">Partida</th>
                <th scope="col" className="gw-supuestos__num">
                  Meses
                </th>
                <th scope="col" className="gw-supuestos__num">
                  Subtotal
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const moved = item.quantity_before !== item.quantity_after;
                return (
                  <tr key={item.code}>
                    <td>
                      <span className="gw-num gw-muted">{item.code}</span> {item.description}
                    </td>
                    <td className="gw-num gw-supuestos__num">
                      {moved && changed && <span className="gw-supuestos__was">{months(Number(item.quantity_before))} → </span>}
                      {months(Number(item.quantity_after))}
                    </td>
                    <td className="gw-num gw-supuestos__num">{item.subtotal_after !== null && currency ? formatMoney(item.subtotal_after, currency) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {changed && costDelta !== null && currency && preview.direct_cost && (
            <p className="gw-muted gw-num">
              Costo directo: {formatMoney(preview.direct_cost, currency)} → {formatMoney(String(Number(preview.direct_cost) + costDelta), currency)}
            </p>
          )}
        </section>
      )}

      {nextRun.length > 0 && (
        <div className="gw-alert gw-alert--info" role="status">
          <span>
            {nextRun.join(', ')}: {nextRun.length === 1 ? 'cambia' : 'cambian'} cantidades y se {nextRun.length === 1 ? 'aplica' : 'aplican'} en la próxima cubicación.
          </span>
        </div>
      )}
    </div>
  );
}

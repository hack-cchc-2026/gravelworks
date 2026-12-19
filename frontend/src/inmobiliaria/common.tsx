import { AlertTriangle, CheckCircle2, Circle, Clock } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { EtapaVista, GarantiaEstado, HitoVista } from './model';

type Look = { icon: typeof Circle; label: string; className: string };

const HITO_LOOK: Record<HitoVista | EtapaVista, Look> = {
  cumplido: { icon: CheckCircle2, label: 'Cumplido', className: 'gw-badge gw-badge--success' },
  cumplida: { icon: CheckCircle2, label: 'Cumplida', className: 'gw-badge gw-badge--success' },
  atrasado: { icon: AlertTriangle, label: 'Atrasado', className: 'gw-badge gw-badge--danger' },
  atrasada: { icon: AlertTriangle, label: 'Atrasada', className: 'gw-badge gw-badge--danger' },
  'en-curso': { icon: Clock, label: 'En curso', className: 'gw-badge gw-badge--info' },
  pendiente: { icon: Circle, label: 'Pendiente', className: 'gw-badge gw-badge--outline' },
};

/** A state with its icon and its words: never only a color. */
export function StateBadge({ state }: { state: HitoVista | EtapaVista }) {
  const { icon: Icon, label, className } = HITO_LOOK[state];
  return (
    <span className={`${className} gw-inm__state`}>
      <Icon aria-hidden="true" />
      {label}
    </span>
  );
}

const GARANTIA_LOOK: Record<GarantiaEstado, Look> = {
  vigente: { icon: CheckCircle2, label: 'Vigente', className: 'gw-badge gw-badge--success' },
  'por-vencer': { icon: AlertTriangle, label: 'Por vencer', className: 'gw-badge gw-badge--warning' },
  vencida: { icon: AlertTriangle, label: 'Vencida', className: 'gw-badge gw-badge--danger' },
  'sin-fecha': { icon: Circle, label: 'Aún no corre', className: 'gw-badge gw-badge--outline' },
};

export function GarantiaBadge({ state }: { state: GarantiaEstado }) {
  const { icon: Icon, label, className } = GARANTIA_LOOK[state];
  return (
    <span className={`${className} gw-inm__state`}>
      <Icon aria-hidden="true" />
      {label}
    </span>
  );
}

/** A field with its label, for the dialogs of the chain. */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId();
  const note = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="gw-field">
      <label className="gw-label" htmlFor={id}>
        {label}
      </label>
      {children({ id, ...(error ? { 'aria-invalid': true as const } : {}), ...(note ? { 'aria-describedby': note } : {}) })}
      {error ? (
        <p id={note} className="gw-field-error">
          {error}
        </p>
      ) : (
        hint && (
          <p id={note} className="gw-hint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

/** A figure of a card: a label, the number and a line that explains it. */
export function Figure({ label, value, note, tone }: { label: string; value: ReactNode; note?: ReactNode; tone?: 'danger' | 'warning' | 'success' }) {
  return (
    <div className="gw-card gw-card--pad gw-inm__figure">
      <p className="gw-muted gw-inm__figure-label">{label}</p>
      <p className={`gw-num gw-inm__figure-value${tone ? ` gw-inm__figure-value--${tone}` : ''}`}>{value}</p>
      {note && <p className="gw-muted gw-inm__figure-note">{note}</p>}
    </div>
  );
}

import { ExternalLink, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import { formatDate } from '../lib/format';
import { formatMoney } from '../itemizado/money';
import { OverflowMenu } from '../ui/OverflowMenu';
import { STAGE_LABEL, stageOf, type PublicProject, type Stage } from './model';

const BADGE: Record<Stage, string> = {
  licitacion: 'gw-badge--info',
  adjudicado: 'gw-badge--outline',
  construccion: 'gw-badge--warning',
  terminado: 'gw-badge--success',
  sin_adjudicar: '',
};

export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="gw-pub__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label={label}>
      <div className="gw-pub__bar-fill" style={{ width: `${value}%` }} />
    </div>
  );
}

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/** The facts of a project that exist; a missing one is not written. */
function facts(project: PublicProject): string[] {
  const money = (value: number) => formatMoney(value, project.currency ?? 'CLP');
  const list: string[] = [];
  if (project.estimatedAmount !== undefined) list.push(`Monto estimado ${money(project.estimatedAmount)}`);
  if (project.supplier && project.awardedAmount !== undefined) list.push(`Adjudicado a ${project.supplier} por ${money(project.awardedAmount)}`);
  else if (project.supplier) list.push(`Adjudicado a ${project.supplier}`);
  else if (project.awardedAmount !== undefined) list.push(`Monto adjudicado ${money(project.awardedAmount)}`);
  if (project.closesAt) list.push(`Cierre ${formatDate(project.closesAt)}`);
  if (project.awardedAt) list.push(`Adjudicación ${formatDate(project.awardedAt)}`);
  return list;
}

type Props = {
  project: PublicProject;
  /** `loading` while Mercado Público is read again; `error` if it could not be. */
  refresh?: 'loading' | 'error';
  onEdit: () => void;
  onRefresh: () => void;
  onRemove: () => void;
};

export function ProjectRow({ project, refresh, onEdit, onRefresh, onRemove }: Props) {
  const stage = stageOf(project);
  const [confirming, setConfirming] = useState(false);
  const questionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // The focus follows the question: into it when it opens, back to the ⋮ when it is cancelled.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) menuRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const host = project.url ? hostOf(project.url) : null;
  const list = facts(project);

  return (
    <li className="gw-list__row gw-pub__row">
      <div className="gw-pub__main">
        <div className="gw-pub__title">
          <h3 className="gw-pub__name">{project.name}</h3>
          <span className={`gw-badge gw-badge--dot ${BADGE[stage]}`}>{STAGE_LABEL[stage]}</span>
        </div>

        {(project.organismo || project.region) && <p className="gw-muted gw-pub__meta">{[project.organismo, project.region].filter(Boolean).join(' · ')}</p>}

        {project.url && (
          <a className="gw-pub__link" href={project.url} target="_blank" rel="noopener noreferrer">
            {project.code ? `Licitación ${project.code}` : `Ver fuente${host ? ` (${host})` : ''}`}
            <ExternalLink aria-hidden="true" />
            <span className="gw-sr-only">, se abre en otra pestaña</span>
          </a>
        )}

        {list.length > 0 && (
          <ul className="gw-pub__facts gw-muted">
            {list.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        )}

        {project.progress !== undefined && (
          <div className="gw-pub__progress">
            <ProgressBar value={project.progress} label={`Avance de obra de ${project.name}`} />
            <span className="gw-num gw-pub__percent">{project.progress}%</span>
          </div>
        )}

        {(project.updatedAt || project.fetchedAt) && (
          <p className="gw-muted gw-pub__stamp">
            {[project.updatedAt && `Etapa y avance actualizados el ${formatDate(project.updatedAt)}`, project.fetchedAt && `Datos de Mercado Público al ${formatDate(project.fetchedAt)}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}

        {refresh === 'error' && (
          <p className="gw-field-error" role="alert">
            No pudimos consultar Mercado Público ahora. Intenta de nuevo en un momento.
          </p>
        )}
      </div>

      <div className="gw-pub__action">
        {confirming ? (
          <div
            role="alertdialog"
            aria-label={`Quitar ${project.name}`}
            aria-describedby={questionId}
            className="gw-pub__confirm"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setConfirming(false);
            }}
          >
            <span id={questionId}>¿Quitar este proyecto de la lista?</span>
            <button ref={cancelRef} type="button" className="gw-btn gw-btn--sm" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--sm gw-btn--danger-solid" onClick={onRemove}>
              Quitar
            </button>
          </div>
        ) : (
          <OverflowMenu
            label={`Acciones de ${project.name}`}
            buttonRef={menuRef as RefObject<HTMLButtonElement>}
            items={[
              { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: onEdit },
              project.code ? {
                label: refresh === 'loading' ? 'Consultando Mercado Público' : 'Actualizar desde Mercado Público',
                icon: <RefreshCw aria-hidden="true" />,
                disabled: refresh === 'loading',
                onSelect: onRefresh,
              } : null,
              { label: 'Quitar de la lista', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => setConfirming(true) },
            ]}
          />
        )}
      </div>
    </li>
  );
}

import { ChevronLeft, Copy, Download, ListChecks } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { ProjectTabs } from '../screens/ProjectTabs';
import { buildCsv, consultasFileName, downloadCsv } from './csv';
import type { Target } from './detect';
import { buildList, copyText, sendable, type Consulta } from './list';
import './pendientes.css';
import { usePendientesState, type UsePendientesState } from './store';
import { usePendientes } from './usePendientes';

const KIND_BADGE: Record<Consulta['kind'], string> = {
  'sin-escala': 'Hoja sin escala',
  error: 'Hoja con error',
  'no-medida': 'Sin medir',
  'sin-medicion': 'Sin medición',
  propia: 'Consulta propia',
};

type Notice = { tone: 'ok' | 'error'; text: string };

/**
 * What could not be measured or is still undefined, as questions for the mandante. The detected ones come from the
 * measurements; the person can edit them, add their own, mark them resolved, copy them or download them.
 */
export function PendientesScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const data = usePendientes(projectId);
  const saved = usePendientesState(projectId);
  const [showResolved, setShowResolved] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const loaded = !data.isLoading && data.error === null;
  const { active, resolved } = buildList(data.pendientes, saved);
  const toSend = sendable(active);

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText(active));
      setNotice({ tone: 'ok', text: plural(toSend.length, 'consulta copiada', 'consultas copiadas') + '.' });
    } catch {
      setNotice({ tone: 'error', text: 'No se pudo copiar. Descarga el CSV.' });
    }
  }

  function download() {
    downloadCsv(buildCsv(active), consultasFileName(project.data?.name));
    setNotice({ tone: 'ok', text: 'Consultas descargadas.' });
  }

  if (project.isError) {
    return (
      <div className="gw-page">
        <div className="gw-alert" role="alert">
          <span>{errorMessage(project.error)}</span>
          <Link to={paths.projects()} className="gw-btn">
            Volver a proyectos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <div>
          <Link
            to={paths.projects()}
            className="gw-icon-btn gw-icon-btn--sm gw-icon-btn--filled"
            aria-label="Volver a proyectos"
            title="Volver a proyectos"
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h1>{project.data?.name ?? <span className="gw-skeleton" style={{ display: 'inline-block', width: 260, height: 26 }} />}</h1>
        </div>
        <div className="gw-pend__actions">
          <button type="button" className="gw-btn" onClick={download} disabled={!loaded || toSend.length === 0}>
            <Download aria-hidden="true" />
            Descargar consultas (CSV)
          </button>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => void copy()} disabled={!loaded || toSend.length === 0}>
            <Copy aria-hidden="true" />
            Copiar consultas
          </button>
        </div>
      </div>

      <ProjectTabs projectId={projectId} />

      {data.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(data.error)}</span>
          <button type="button" className="gw-btn" onClick={data.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {data.isLoading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando los pendientes">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {loaded && (
        <>
          <p className="gw-pend__summary gw-muted" aria-live="polite">
            {active.length === 0 ? 'No hay pendientes.' : `${plural(active.length, 'pendiente', 'pendientes')} para llevar a la ronda de consultas.`}
            {notice && (
              <span role="status" className={notice.tone === 'error' ? 'gw-pend__notice is-error' : 'gw-pend__notice'}>
                {' '}
                {notice.text}
              </span>
            )}
          </p>

          {active.length === 0 && (
            <div className="gw-card gw-empty">
              <ListChecks aria-hidden="true" />
              <div>
                <h2>{data.hasSheets ? 'No hay pendientes' : 'Todavía no hay nada que revisar'}</h2>
                <p className="gw-muted">
                  {data.hasSheets
                    ? 'Todas las hojas tienen escala y todas las partidas se midieron. Si tienes una duda propia, agrégala abajo.'
                    : 'Sube las hojas y crea partidas: lo que no se pueda medir aparece aquí como pregunta.'}
                </p>
              </div>
              {!data.hasSheets && (
                <Link to={paths.project(projectId)} className="gw-btn">
                  Ir a las hojas
                </Link>
              )}
            </div>
          )}

          {active.length > 0 && (
            <ol className="gw-pend__list" aria-label="Pendientes">
              {active.map((item) => (
                <ConsultaCard key={item.id} item={item} projectId={projectId} saved={saved} />
              ))}
            </ol>
          )}

          <AddQuery onAdd={saved.addCustom} />

          {resolved.length > 0 && (
            <section className="gw-pend__resolved" aria-label="Resueltos">
              <button
                type="button"
                className="gw-btn gw-btn--text"
                aria-expanded={showResolved}
                aria-controls="gw-pend-resolved-list"
                onClick={() => setShowResolved((value) => !value)}
              >
                {showResolved ? 'Ocultar resueltos' : 'Ver resueltos'} ({resolved.length})
              </button>
              {showResolved && (
                <ol id="gw-pend-resolved-list" className="gw-pend__list" aria-label="Pendientes resueltos">
                  {resolved.map((item) => (
                    <ConsultaCard key={item.id} item={item} projectId={projectId} saved={saved} />
                  ))}
                </ol>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function targetLink(projectId: string, target: Target, conditionTitle: string | null) {
  if (target.pageId === null) return { to: paths.project(projectId), text: 'Ir a las hojas', label: undefined };
  const to = target.conditionId ? paths.pageEvidence(projectId, target.pageId, target.conditionId) : paths.page(projectId, target.pageId);
  const text = `Abrir ${target.pageName ?? 'la hoja'}`;
  return { to, text, label: conditionTitle ? `${text} con la partida ${conditionTitle}` : undefined };
}

type CardProps = { item: Consulta; projectId: string; saved: UsePendientesState };

function ConsultaCard({ item, projectId, saved }: CardProps) {
  const fieldId = useId();
  const [confirming, setConfirming] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const questionId = useId();

  // Focus follows the confirmation: into it when it opens, back to the action when it is cancelled.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) deleteRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const own = item.kind === 'propia';
  const isPartida = item.kind === 'no-medida' || item.kind === 'sin-medicion';
  const links = item.resolved ? [] : item.targets.map((target) => targetLink(projectId, target, isPartida ? item.title : null));
  // Several sheets of the same pending that open the same place (the list of sheets) show one link.
  const shownLinks = links.filter((link, index) => links.findIndex((other) => other.to === link.to) === index);

  return (
    <li className={item.resolved ? 'gw-card gw-pend__item is-resolved' : 'gw-card gw-pend__item'} data-pendiente-id={item.id}>
      <div className="gw-pend__head">
        <span className={item.resolved ? 'gw-badge gw-badge--success' : own ? 'gw-badge gw-badge--info' : 'gw-badge gw-badge--warning'}>
          {item.resolved ? 'Resuelto' : KIND_BADGE[item.kind]}
        </span>
        {!own && <h2>{item.title}</h2>}
        {item.reason !== '' && <span className="gw-pend__reason">{item.reason}</span>}
      </div>
      {item.detail !== '' && <p className="gw-muted gw-pend__detail">{item.detail}</p>}

      <div className="gw-field">
        <label className="gw-label" htmlFor={fieldId}>
          Pregunta para el mandante
        </label>
        <textarea
          id={fieldId}
          className="gw-textarea"
          rows={3}
          value={item.question}
          onChange={(event) => saved.setQuestion(item.id, event.target.value)}
        />
      </div>

      {confirming ? (
        <div
          role="alertdialog"
          aria-label="Borrar consulta"
          aria-describedby={questionId}
          className="gw-pend__confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setConfirming(false);
          }}
        >
          <p id={questionId}>¿Borrar esta consulta? No se puede deshacer.</p>
          <div className="gw-pend__confirm-actions">
            <button ref={cancelRef} type="button" className="gw-btn" onClick={() => setConfirming(false)}>
              Cancelar
            </button>
            <button type="button" className="gw-btn gw-btn--danger-solid" onClick={() => saved.removeCustom(item.id)}>
              Borrar consulta
            </button>
          </div>
        </div>
      ) : (
        <div className="gw-pend__row-actions">
          {shownLinks.map((link) => (
            <Link key={link.to} to={link.to} className="gw-btn gw-btn--text" aria-label={link.label}>
              {link.text}
            </Link>
          ))}
          {own && (
            <button ref={deleteRef} type="button" className="gw-btn gw-btn--text gw-pend__delete" onClick={() => setConfirming(true)}>
              Borrar
            </button>
          )}
          {item.edited && !item.resolved && (
            <button type="button" className="gw-btn gw-btn--text" onClick={() => saved.setQuestion(item.id, null)}>
              Restaurar pregunta
            </button>
          )}
          <button type="button" className="gw-btn" onClick={() => saved.setResolved(item.id, !item.resolved)}>
            {item.resolved ? 'Reabrir' : 'Marcar como resuelto'}
          </button>
        </div>
      )}
    </li>
  );
}

function AddQuery({ onAdd }: { onAdd: (text: string) => string | null }) {
  const [text, setText] = useState('');
  const fieldId = useId();

  return (
    <form
      className="gw-card gw-card--pad gw-pend__add"
      onSubmit={(event) => {
        event.preventDefault();
        if (onAdd(text) !== null) setText('');
      }}
    >
      <div className="gw-field">
        <label className="gw-label" htmlFor={fieldId}>
          Agregar una consulta propia
        </label>
        <textarea
          id={fieldId}
          className="gw-textarea"
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Por ejemplo: ¿Qué espesor tiene el radier del patio?"
        />
      </div>
      <div className="gw-pend__row-actions">
        <button type="submit" className="gw-btn gw-btn--primary" disabled={text.trim() === ''}>
          Agregar consulta
        </button>
      </div>
    </form>
  );
}

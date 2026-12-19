import { Copy, Download, ListChecks, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useProject } from '../api/queries';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { ProjectActions, ProjectFilters, ProjectNote } from '../project/ProjectLayout';
import { OverflowMenu, type OverflowMenuItem } from '../ui/OverflowMenu';
import { AclaracionesView } from './aclaraciones/AclaracionesView';
import { answersByQuery } from './aclaraciones/answers';
import { referenceText } from './aclaraciones/format';
import { useAclaraciones } from './aclaraciones/store';
import { buildCsv, consultasFileName, downloadCsv } from './csv';
import type { Target } from './detect';
import { buildList, copyText, sendable, type Consulta } from './list';
import './pendientes.css';
import { usePendientesState, type UsePendientesState } from './store';
import { usePendientes } from './usePendientes';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { usePendientesView } from '../assistant/views/pendientes';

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
  useViewAgent(usePendientesView(projectId));
  const project = useProject(projectId);
  const data = usePendientes(projectId);
  const saved = usePendientesState(projectId);
  const [showResolved, setShowResolved] = useState(false);
  const [params, setParams] = useSearchParams();
  const view = params.get('vista') === 'aclaraciones' ? 'aclaraciones' : 'consultas';
  const [notice, setNotice] = useState<Notice | null>(null);

  const loaded = !data.isLoading && data.error === null;
  const aclaraciones = useAclaraciones(projectId);
  const answers = useMemo(() => answersByQuery(aclaraciones.items), [aclaraciones.items]);
  const { active, resolved } = buildList(data.pendientes, saved, answers);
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

  const downloadItem: OverflowMenuItem = {
    label: 'Descargar CSV',
    icon: <Download aria-hidden="true" />,
    title: 'Descargar las consultas en CSV',
    disabled: !loaded || toSend.length === 0,
    onSelect: download,
  };

  return (
    <>
      <ProjectFilters>
        <div className="gw-segmented" role="group" aria-label="Vista de pendientes">
          {(['consultas', 'aclaraciones'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === view}
              onClick={() => setParams(option === 'consultas' ? {} : { vista: option }, { replace: true })}
            >
              {option === 'consultas' ? 'Consultas' : 'Aclaraciones'}
            </button>
          ))}
        </div>
      </ProjectFilters>

      {view === 'aclaraciones' ? (
        <AclaracionesView projectId={projectId} consultas={[...active, ...resolved]} />
      ) : (
        <>
          <ProjectActions
            compactItems={[
              { label: 'Copiar', icon: <Copy aria-hidden="true" />, title: 'Copiar las consultas', disabled: !loaded || toSend.length === 0, onSelect: () => void copy() },
              downloadItem,
            ]}
          >
            {/* Only when there is something to copy: never a grey button that cannot be pressed. */}
            {loaded && toSend.length > 0 && (
              <button type="button" className="gw-btn gw-btn--primary" onClick={() => void copy()} title="Copiar las consultas">
                <Copy aria-hidden="true" />
                Copiar
              </button>
            )}
            <OverflowMenu items={[downloadItem]} />
          </ProjectActions>

          {loaded && (
            <ProjectNote>
              <span className="gw-pend__summary">
                {active.length === 0 ? 'No hay pendientes.' : plural(active.length, 'pendiente', 'pendientes')}
                {notice && (
                  <span role="status" className={notice.tone === 'error' ? 'gw-pend__notice is-error' : 'gw-pend__notice'}>
                    {' '}
                    {notice.text}
                  </span>
                )}
              </span>
            </ProjectNote>
          )}

          {data.error !== null && (
            <div className="gw-alert" role="alert">
              <span>{errorMessage(data.error)}</span>
              <button type="button" className="gw-btn" onClick={data.refetch}>
                Reintentar
              </button>
            </div>
          )}

          {data.isLoading && (
            <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando los pendientes">
              {[0, 1].map((i) => (
                <div key={i} className="gw-list__row">
                  <span className="gw-skeleton gw-skeleton--text" style={{ width: `${60 - i * 12}%` }} />
                </div>
              ))}
            </div>
          )}

          {loaded && (
            <>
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
                      Ver hojas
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
                    Resueltos
                    {' '}
                    <span className="gw-badge">{resolved.length}</span>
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
        </>
      )}
    </>
  );
}

function targetLink(projectId: string, target: Target, conditionTitle: string | null) {
  if (target.pageId === null) return { to: paths.project(projectId), text: 'Ver hojas', label: undefined };
  const to = target.conditionId ? paths.pageEvidence(projectId, target.pageId, target.conditionId) : paths.page(projectId, target.pageId);
  // The text is short; the name of the sheet (and the partida) is in the accessible name and the tooltip.
  const name = `Abrir ${target.pageName ?? 'la hoja'}`;
  return { to, text: 'Abrir hoja', label: conditionTitle ? `${name} con la partida ${conditionTitle}` : name };
}

type CardProps = { item: Consulta; projectId: string; saved: UsePendientesState };

function ConsultaCard({ item, projectId, saved }: CardProps) {
  const fieldId = useId();
  // Both destructive actions of a card ask first, in place: deleting an own query and dropping a saved edit.
  const [confirming, setConfirming] = useState<'delete' | 'restore' | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  const questionId = useId();

  // Focus follows the confirmation: into it when it opens, back to the ⋮ of the card when it is cancelled.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) menuRef.current?.focus();
    wasConfirming.current = confirming !== null;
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
          {item.closedByAnswer ? 'Respondida' : item.resolved ? 'Resuelto' : KIND_BADGE[item.kind]}
        </span>
        {!own && <h2>{item.title}</h2>}
        {item.reason !== '' && <span className="gw-pend__reason">{item.reason}</span>}
      </div>
      {item.detail !== '' && <p className="gw-muted gw-pend__detail">{item.detail}</p>}
      {item.answeredBy.length > 0 && (
        <p className="gw-pend__answer">
          {item.answeredBy.map((answer, index) => (
            <span key={answer.id}>
              {index > 0 && ', '}
              <Link to={paths.aclaracion(projectId, answer.id)}>{answer.stillOpen ? 'Respondida en parte' : 'Respondida'} por {referenceText(answer.reference)}</Link>
            </span>
          ))}
          {!item.resolved && '. Sigue abierta: aún falta definirlo.'}
        </p>
      )}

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
          aria-label={confirming === 'delete' ? 'Borrar consulta' : 'Restaurar pregunta'}
          aria-describedby={questionId}
          className="gw-pend__confirm"
          onKeyDown={(event) => {
            if (event.key === 'Escape') setConfirming(null);
          }}
        >
          <p id={questionId}>
            {confirming === 'delete' ? '¿Borrar esta consulta? No se puede deshacer.' : '¿Volver a la pregunta original? Se pierde lo que editaste.'}
          </p>
          <div className="gw-pend__confirm-actions">
            <button ref={cancelRef} type="button" className="gw-btn" onClick={() => setConfirming(null)}>
              Cancelar
            </button>
            {confirming === 'delete' ? (
              <button type="button" className="gw-btn gw-btn--danger-solid" onClick={() => saved.removeCustom(item.id)}>
                Borrar consulta
              </button>
            ) : (
              <button
                type="button"
                className="gw-btn gw-btn--danger-solid"
                onClick={() => {
                  saved.setQuestion(item.id, null);
                  setConfirming(null);
                }}
              >
                Restaurar pregunta
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="gw-pend__row-actions">
          {shownLinks.map((link) => (
            <Link key={link.to} to={link.to} className="gw-btn gw-btn--text" aria-label={link.label} title={link.label}>
              {link.text}
            </Link>
          ))}
          {!item.closedByAnswer && (
            <button type="button" className="gw-btn" onClick={() => saved.setResolved(item.id, !item.resolved)}>
              {item.resolved ? 'Reabrir' : 'Resolver'}
            </button>
          )}
          <OverflowMenu
            label={`Más acciones de ${own ? 'la consulta propia' : item.title}`}
            buttonRef={menuRef}
            items={[
              item.edited &&
                !item.resolved && { label: 'Restaurar pregunta', icon: <RotateCcw aria-hidden="true" />, onSelect: () => setConfirming('restore') },
              own && { label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: () => setConfirming('delete') },
            ]}
          />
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

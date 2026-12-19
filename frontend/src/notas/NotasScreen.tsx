import { ClipboardList, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { paths } from '../app/paths';
import { useItemizado } from '../itemizado/useItemizado';
import { plural } from '../lib/format';
import { referenceLabel } from '../pendientes/aclaraciones/format';
import { useAclaraciones } from '../pendientes/aclaraciones/store';
import { rowTitle } from '../presupuesto/csv';
import { ProjectActions } from '../project/ProjectLayout';
import { Meter } from '../resumen/Meter';
import { makeBar } from '../resumen/types';
import { addNota, loadNotas, patchNota, removeNota } from './actions';
import { isComplete, linkExists, NOTA_SECTIONS, notasOf, notasProgress, type LinkTargets, type Nota, type NotaLink } from './model';
import { useNotas } from './store';
import { templateNotas } from './template';
import './notas.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useNotasView } from '../assistant/views/notas';

const makeId = () => crypto.randomUUID();

type LinkOption = { value: string; link: NotaLink };

const valueOf = (link: NotaLink) => (link.kind === 'aclaracion' ? `acl:${link.id}` : `par:${link.key}`);

/**
 * The notes that go with the budget: general ones (validity, currency, payment, term, what is left out) and technical
 * ones (assumptions of the takeoff, specifications, alternatives, what waits for an answer). Each note can point at an
 * aclaración of Pendientes or at a row of the itemizado. The notes go at the end of the CSV of Presupuesto.
 */
export function NotasScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useNotasView(projectId));
  const itemizado = useItemizado(projectId);
  const aclaraciones = useAclaraciones(projectId);
  const { state, update } = useNotas(projectId);
  const [asking, setAsking] = useState(false);

  const progress = notasProgress(state.items);
  const bar = makeBar(progress.complete, progress.total);
  const pending = state.items.filter((nota) => nota.text.trim() !== '' && !isComplete(nota)).length;

  const aclaracionOptions: LinkOption[] = aclaraciones.items.map((item) => ({
    value: `acl:${item.id}`,
    link: { kind: 'aclaracion', id: item.id, label: `Aclaración ${referenceLabel(item.reference)}` },
  }));
  const partidaOptions: LinkOption[] = itemizado.rows.map((row) => ({
    value: `par:${row.key}`,
    link: { kind: 'partida', key: row.key, label: rowTitle(row, itemizado.rows) },
  }));
  const targets: LinkTargets = {
    aclaraciones: new Set(aclaraciones.items.map((item) => item.id)),
    partidas: new Set(itemizado.rows.map((row) => row.key)),
  };

  function applyTemplate(mode: 'append' | 'replace') {
    update((current) => loadNotas(current, templateNotas(makeId), mode));
    setAsking(false);
  }

  function askForTemplate() {
    if (state.items.length > 0) setAsking(true);
    else applyTemplate('append');
  }

  return (
    <div className="gw-notas">
      <ProjectActions
        compactItems={[
          { label: 'Cargar plantilla', icon: <ClipboardList aria-hidden="true" />, title: 'Carga las notas tipo de un presupuesto, para editarlas', onSelect: askForTemplate },
          { label: 'Ver Presupuesto', title: 'Ir al presupuesto, que lleva las notas en su CSV', to: paths.presupuesto(projectId) },
        ]}
      >
        <button type="button" className={state.items.length === 0 ? 'gw-btn gw-btn--primary' : 'gw-btn'} onClick={askForTemplate} title="Carga las notas tipo de un presupuesto, para editarlas">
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
        <section className="gw-alert gw-alert--info gw-notas__ask" aria-label="Cargar la plantilla">
          <p>{`Ya tienes ${plural(state.items.length, 'nota', 'notas')}. ¿Qué hago con la plantilla?`}</p>
          <div className="gw-notas__ask-actions">
            <button type="button" className="gw-btn" onClick={() => applyTemplate('append')}>
              Agregar al final
            </button>
            <button type="button" className="gw-btn gw-btn--danger" onClick={() => applyTemplate('replace')}>
              Reemplazar todo
            </button>
            <button type="button" className="gw-btn gw-btn--text" onClick={() => setAsking(false)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {state.items.length > 0 && (
        <section className="gw-card gw-card--pad gw-notas__summary" aria-label="Avance de las notas">
          <div className="gw-notas__progress">
            <span className="gw-notas__stat-label">Avance de las notas</span>
            {bar ? (
              <>
                <strong className="gw-num gw-notas__stat-value">
                  {bar.done} de {bar.total} <span className="gw-muted gw-notas__stat-unit">completas</span>
                </strong>
                <Meter bar={bar} label="Notas completas de la plantilla" />
              </>
            ) : (
              <strong className="gw-num gw-notas__stat-value">—</strong>
            )}
            <span className="gw-muted">
              {bar
                ? 'Una nota está completa cuando tiene texto y no le quedan campos [entre corchetes] por llenar.'
                : 'Estas son todas notas tuyas: el avance cuenta las de la plantilla.'}
              {progress.own > 0 && ` Además, ${plural(progress.own, 'nota tuya', 'notas tuyas')}.`}
            </span>
          </div>
          <p className="gw-muted gw-notas__where">
            {pending > 0 && `${plural(pending, 'nota tiene', 'notas tienen')} campos por llenar y saldrán así en el CSV. `}
            Las notas con texto salen al final del CSV del <Link to={paths.presupuesto(projectId)}>presupuesto</Link>.
          </p>
        </section>
      )}

      {state.items.length === 0 && (
        <div className="gw-card gw-empty">
          <ClipboardList aria-hidden="true" />
          <div>
            <h2>Todavía no hay notas</h2>
            <p className="gw-muted">
              Carga la plantilla para partir de las notas tipo de un presupuesto, o escribe las tuyas. Cada nota puede enlazar una aclaración de Pendientes o una partida.
            </p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary" onClick={askForTemplate}>
            Cargar plantilla
          </button>
        </div>
      )}

      {NOTA_SECTIONS.map((section) => {
        const notes = notasOf(state.items, section.id);
        return (
          <section key={section.id} className="gw-card gw-notas__section" aria-label={section.label}>
            <header className="gw-notas__section-head">
              <h2 className="gw-notas__section-title">{section.label}</h2>
              <p className="gw-muted gw-notas__section-hint">{section.hint}</p>
            </header>
            {notes.length > 0 && (
              <ul className="gw-notas__list">
                {notes.map((nota, index) => (
                  <li key={nota.id}>
                    <NotaEditor
                      nota={nota}
                      code={`${section.prefix}${index + 1}`}
                      projectId={projectId}
                      aclaraciones={aclaracionOptions}
                      partidas={partidaOptions}
                      targets={targets}
                      onChange={(patch) => update((current) => patchNota(current, nota.id, patch))}
                      onRemove={() => update((current) => removeNota(current, nota.id))}
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="gw-notas__section-foot">
              <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => update((current) => addNota(current, section.id, makeId()))}>
                <Plus aria-hidden="true" />
                Agregar nota {section.id === 'generales' ? 'general' : 'técnica'}
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}

type NotaEditorProps = {
  nota: Nota;
  code: string;
  projectId: string;
  aclaraciones: readonly LinkOption[];
  partidas: readonly LinkOption[];
  targets: LinkTargets;
  onChange: (patch: { title?: string; text?: string; link?: NotaLink | null }) => void;
  onRemove: () => void;
};

function NotaEditor({ nota, code, projectId, aclaraciones, partidas, targets, onChange, onRemove }: NotaEditorProps) {
  const label = nota.title.trim() === '' ? `nota ${code}` : nota.title;
  const complete = isComplete(nota);
  const gone = nota.link !== null && !linkExists(nota.link, targets);
  const current = nota.link ? valueOf(nota.link) : '';

  function selectLink(value: string) {
    if (value === '') return onChange({ link: null });
    const option = [...aclaraciones, ...partidas].find((candidate) => candidate.value === value);
    // The saved link of a target that no longer exists is kept as it is when it is chosen again.
    if (option) onChange({ link: option.link });
  }

  return (
    <div className="gw-notas__note">
      <div className="gw-notas__note-head">
        <span className="gw-notas__code gw-num">{code}</span>
        <input
          type="text"
          className="gw-input gw-input--sm gw-notas__title"
          aria-label={`Título de ${label}`}
          placeholder="Título de la nota"
          value={nota.title}
          onChange={(event) => onChange({ title: event.target.value })}
        />
        {nota.fromTemplate &&
          (complete ? (
            <span className="gw-badge gw-badge--success">Completa</span>
          ) : (
            <span className="gw-badge gw-badge--warning">{nota.text.trim() === '' ? 'Sin texto' : 'Campos por llenar'}</span>
          ))}
        <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Quitar ${label}`} title="Quitar la nota" onClick={onRemove}>
          <Trash2 aria-hidden="true" />
        </button>
      </div>
      <textarea
        className="gw-textarea"
        aria-label={`Texto de ${label}`}
        placeholder="Escribe la nota"
        rows={3}
        value={nota.text}
        onChange={(event) => onChange({ text: event.target.value })}
      />
      <div className="gw-notas__link">
        <label className="gw-notas__link-label" htmlFor={`link-${nota.id}`}>
          Enlace
        </label>
        <select id={`link-${nota.id}`} className="gw-select gw-input--sm" value={current} onChange={(event) => selectLink(event.target.value)}>
          <option value="">Sin enlace</option>
          {gone && nota.link && <option value={current}>{`${nota.link.label} (ya no existe)`}</option>}
          {aclaraciones.length > 0 && (
            <optgroup label="Aclaraciones de Pendientes">
              {aclaraciones.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.link.label}
                </option>
              ))}
            </optgroup>
          )}
          {partidas.length > 0 && (
            <optgroup label="Partidas del itemizado">
              {partidas.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.link.label}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {nota.link && !gone && (
          <Link
            className="gw-btn gw-btn--text gw-btn--sm"
            to={nota.link.kind === 'aclaracion' ? paths.aclaracion(projectId, nota.link.id) : paths.itemizado(projectId)}
            aria-label={`Ver ${nota.link.label}`}
          >
            <ExternalLink aria-hidden="true" />
            Ver
          </Link>
        )}
        {gone && <span className="gw-badge gw-badge--danger">Ya no existe</span>}
      </div>
    </div>
  );
}

import { FileSearch, ListPlus, ListTodo, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { paths } from '../app/paths';
import { useEnfocarDesdeUrl } from '../gestion/cronograma/focus';
import { formatDay, todayDay, type Day } from '../gestion/dates';
import { ConfirmDelete, Modal } from '../gestion/Modal';
import { addTarea } from '../gestion/model';
import { useGestion } from '../gestion/store';
import type { Persona } from '../gestion/types';
import { plural } from '../lib/format';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { ClampText } from '../ui/ClampText';
import { OverflowMenu } from '../ui/OverflowMenu';
import { EntregableForm, type EntregableValues } from './EntregableForm';
import {
  SIN_FILTRO,
  SIN_RESPONSABLE,
  addEntregable,
  agruparPorSobre,
  cifras,
  estaVencido,
  filtrar,
  newId,
  reemplazarItems,
  removeEntregable,
  resumenCorto,
  responsableVigente,
  tareaDeEntregable,
  tareaDesdeEntregable,
  textoPlazo,
  updateEntregable,
  vencimientoPorDefecto,
  type Filtro,
} from './model';
import { AVISO_SIMULADO, leerBasesSimulado } from './plantilla';
import { useEntregables } from './store';
import { ESTADOS_ENTREGABLE, ESTADO_ENTREGABLE_LABEL, SOBRE_LABEL, type Entregable, type EstadoEntregable } from './types';
import './entregables.css';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useEntregablesView } from '../assistant/views/entregables';

/** What the notice says once the task exists; it must stay short. */
const AVISO_TAREA = 'Tarea creada en Gestión';

type Dialog = { kind: 'form'; item: Entregable | null } | { kind: 'borrar'; item: Entregable } | { kind: 'reemplazar' };

/**
 * What the bases ask the company to deliver in each envelope, who prepares it and by when. The reading of the bases is
 * simulated for the demo and says so. Everything is saved in the browser, per project.
 */
export function EntregablesScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useEntregablesView(projectId));
  const { state, update } = useEntregables(projectId);
  const { state: gestion, update: updateGestion } = useGestion(projectId);
  const [filtro, setFiltro] = useState<Filtro>(SIN_FILTRO);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The cronograma of Gestión links here with ?entregable=<id>.
  useEnfocarDesdeUrl('entregable', 'data-entregable-id', state.items.length);
  // The task of Gestión that was just made from an item: a short notice with a link to it.
  const [tareaCreada, setTareaCreada] = useState<string | null>(null);

  // Read at every render: the screen is only alive while someone looks at it.
  const today: Day = todayDay();
  const { equipo } = gestion;
  const cierre = gestion.fechas.cierre;
  const { items } = state;
  const figures = cifras(items, today);
  const visibles = filtrar(items, filtro, equipo);
  const grupos = agruparPorSobre(visibles);
  const filtrando = filtro.responsable !== '' || filtro.estado !== '';
  const hayLecturaSimulada = items.some((item) => item.origen === 'simulada');
  const closeDialog = () => setDialog(null);

  function cargarDesdeLasBases() {
    const cargados = leerBasesSimulado(cierre);
    update((current) => reemplazarItems(current, cargados));
    setFiltro(SIN_FILTRO);
    setTareaCreada(null);
    const sinCierre = cierre === null ? ' Anota el cierre en Gestión para que tengan vencimiento.' : '';
    setNotice(`${plural(cargados.length, 'entregable cargado', 'entregables cargados')}. ${AVISO_SIMULADO}.${sinCierre}`);
    closeDialog();
  }

  function crearTarea(item: Entregable) {
    const existente = tareaDeEntregable(item, gestion.tareas);
    if (existente === null) {
      const tarea = tareaDesdeEntregable(item, equipo, today);
      updateGestion((current) => addTarea(current, tarea));
      setTareaCreada(tarea.id);
    } else {
      setTareaCreada(existente);
    }
    setNotice(null);
  }

  function pedirCarga() {
    if (items.length > 0) setDialog({ kind: 'reemplazar' });
    else cargarDesdeLasBases();
  }

  function guardar(values: EntregableValues) {
    const editing = dialog?.kind === 'form' ? dialog.item : null;
    if (editing) update((current) => updateEntregable(current, editing.id, values));
    else update((current) => addEntregable(current, { ...values, id: newId(), origen: 'manual' }));
    closeDialog();
  }

  return (
    <>
      <ProjectActions
        compactItems={[
          { label: 'Agregar entregable', icon: <Plus aria-hidden="true" />, onSelect: () => setDialog({ kind: 'form', item: null }) },
          { label: 'Cargar desde las bases', icon: <Wand2 aria-hidden="true" />, title: AVISO_SIMULADO, onSelect: pedirCarga },
        ]}
      >
        <button type="button" className="gw-btn gw-btn--primary" onClick={() => setDialog({ kind: 'form', item: null })}>
          <Plus aria-hidden="true" />
          Agregar entregable
        </button>
        <OverflowMenu items={[{ label: 'Cargar desde las bases', icon: <Wand2 aria-hidden="true" />, title: AVISO_SIMULADO, onSelect: pedirCarga }]} />
      </ProjectActions>
      <ProjectNote>{resumenCorto(items, today)}</ProjectNote>

      {notice && (
        <p role="status" className="gw-ent__notice">
          {notice}
        </p>
      )}

      {tareaCreada && (
        <p role="status" className="gw-ent__notice">
          {AVISO_TAREA} <Link to={paths.gestionTarea(projectId, tareaCreada)}>Ver tarea</Link>
        </p>
      )}

      {items.length === 0 ? (
        <div className="gw-card gw-empty">
          <FileSearch aria-hidden="true" />
          <div>
            <h2>Todavía no hay entregables</h2>
            <p className="gw-muted">
              Anota lo que las bases piden en cada sobre y reparte quién lo prepara. Puedes partir de una lista típica de licitación de obra y ajustarla.
            </p>
            <p className="gw-ent__sim">{AVISO_SIMULADO}.</p>
          </div>
          <div className="gw-ent__empty-actions">
            <button type="button" className="gw-btn gw-btn--primary" onClick={pedirCarga}>
              <Wand2 aria-hidden="true" />
              Cargar desde las bases
            </button>
            <button type="button" className="gw-btn" onClick={() => setDialog({ kind: 'form', item: null })}>
              <Plus aria-hidden="true" />
              Agregar entregable
            </button>
          </div>
        </div>
      ) : (
        <>
          <dl className="gw-ent__figures" aria-label="Cifras de los entregables">
            <div className="gw-card gw-ent__figure">
              <dt>Total</dt>
              <dd className="gw-num">{figures.total}</dd>
            </div>
            <div className="gw-card gw-ent__figure">
              <dt>Listos</dt>
              <dd className="gw-num">
                {figures.listos}
                <span className="gw-muted gw-ent__figure-of"> de {figures.total}</span>
              </dd>
            </div>
            <div className={figures.vencidos > 0 ? 'gw-card gw-ent__figure is-late' : 'gw-card gw-ent__figure'}>
              <dt>Vencidos</dt>
              <dd className="gw-num">{figures.vencidos}</dd>
            </div>
          </dl>

          {hayLecturaSimulada && (
            <p className="gw-ent__sim gw-ent__sim--bar">
              <Wand2 aria-hidden="true" />
              <span>
                {AVISO_SIMULADO}. Las fuentes de la lista son de ejemplo: contrástalas con las bases reales antes de usarla.
              </span>
            </p>
          )}

          <div className="gw-gest__filters gw-filters" role="group" aria-label="Filtros de entregables">
            <div className="gw-field">
              <label className="gw-label" htmlFor="gw-ent-filtro-responsable">
                Responsable
              </label>
              <select
                id="gw-ent-filtro-responsable"
                className="gw-select gw-input--sm"
                value={filtro.responsable}
                onChange={(event) => setFiltro({ ...filtro, responsable: event.target.value })}
              >
                <option value="">Todos</option>
                {equipo.map((persona) => (
                  <option key={persona.id} value={persona.id}>
                    {persona.nombre}
                  </option>
                ))}
                <option value={SIN_RESPONSABLE}>Sin responsable</option>
              </select>
            </div>
            <div className="gw-field">
              <label className="gw-label" htmlFor="gw-ent-filtro-estado">
                Estado
              </label>
              <select
                id="gw-ent-filtro-estado"
                className="gw-select gw-input--sm"
                value={filtro.estado}
                onChange={(event) => setFiltro({ ...filtro, estado: event.target.value as Filtro['estado'] })}
              >
                <option value="">Todos los estados</option>
                {ESTADOS_ENTREGABLE.map((estado) => (
                  <option key={estado} value={estado}>
                    {ESTADO_ENTREGABLE_LABEL[estado]}
                  </option>
                ))}
              </select>
            </div>
            {filtrando && (
              <button type="button" className="gw-btn gw-btn--sm gw-btn--text gw-gest__filters-clear" onClick={() => setFiltro(SIN_FILTRO)}>
                Quitar filtros
              </button>
            )}
          </div>

          {equipo.length === 0 && (
            <p className="gw-muted gw-ent__hint">
              Todavía no hay equipo para asignar responsables. Agrega a las personas en <Link to={paths.gestion(projectId)}>Gestión</Link>.
            </p>
          )}

          {grupos.length === 0 && (
            <div className="gw-card gw-empty gw-empty--compact">
              <ListPlus aria-hidden="true" />
              <p className="gw-muted">Ningún entregable cumple el filtro.</p>
              <button type="button" className="gw-btn" onClick={() => setFiltro(SIN_FILTRO)}>
                Quitar filtros
              </button>
            </div>
          )}

          {grupos.map((grupo) => (
            <section key={grupo.sobre} className="gw-gest__group" aria-labelledby={`gw-ent-sobre-${grupo.sobre}`}>
              <h2 id={`gw-ent-sobre-${grupo.sobre}`} className="gw-gest__group-title">
                {SOBRE_LABEL[grupo.sobre]} <span className="gw-muted gw-num">{plural(grupo.items.length, 'entregable', 'entregables')}</span>
              </h2>
              <ul className="gw-card gw-list" aria-label={`Entregables del ${SOBRE_LABEL[grupo.sobre].toLowerCase()}`}>
                {grupo.items.map((item) => (
                  <EntregableRow
                    key={item.id}
                    item={item}
                    equipo={equipo}
                    today={today}
                    tareaId={tareaDeEntregable(item, gestion.tareas)}
                    projectId={projectId}
                    onCrearTarea={() => crearTarea(item)}
                    onEstado={(estado) => update((current) => updateEntregable(current, item.id, { estado }))}
                    onResponsable={(responsableId) => update((current) => updateEntregable(current, item.id, { responsableId }))}
                    onEditar={() => setDialog({ kind: 'form', item })}
                    onBorrar={() => setDialog({ kind: 'borrar', item })}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {dialog?.kind === 'form' && (
        <EntregableForm inicial={dialog.item} equipo={equipo} vencimientoInicial={vencimientoPorDefecto(cierre)} onSave={guardar} onClose={closeDialog} />
      )}
      {dialog?.kind === 'borrar' && (
        <ConfirmDelete
          title="Borrar entregable"
          message={`¿Borrar el entregable «${dialog.item.nombre}»? No se puede deshacer.`}
          action="Borrar entregable"
          onClose={closeDialog}
          onConfirm={() => {
            const { item } = dialog;
            update((current) => removeEntregable(current, item.id));
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === 'reemplazar' && (
        <Modal
          title="Cargar desde las bases"
          alert
          onClose={closeDialog}
          foot={
            <>
              <button type="button" className="gw-btn gw-btn--text" autoFocus onClick={closeDialog}>
                Cancelar
              </button>
              <button type="button" className="gw-btn gw-btn--danger-solid" onClick={cargarDesdeLasBases}>
                Reemplazar la lista
              </button>
            </>
          }
        >
          <p>
            Ya hay {plural(items.length, 'entregable', 'entregables')}. Si cargas la lista, se reemplazan por los de una lectura de las bases, con sus responsables y estados. No se puede deshacer.
          </p>
          <p className="gw-ent__sim">{AVISO_SIMULADO}.</p>
        </Modal>
      )}
    </>
  );
}

type RowProps = {
  item: Entregable;
  equipo: readonly Persona[];
  today: Day;
  projectId: string;
  /** The task of Gestión made from this item, if there is one. */
  tareaId: string | null;
  onCrearTarea: () => void;
  onEstado: (estado: EstadoEntregable) => void;
  onResponsable: (responsableId: string | null) => void;
  onEditar: () => void;
  onBorrar: () => void;
};

/** One deliverable: what is asked and where, who prepares it, when it expires and where it stands. */
function EntregableRow({ item, equipo, today, projectId, tareaId, onCrearTarea, onEstado, onResponsable, onEditar, onBorrar }: RowProps) {
  const plazo = textoPlazo(item, today);
  const vencido = estaVencido(item, today);
  return (
    <li className={`gw-list__row gw-ent__row is-${item.estado}${vencido ? ' is-late' : ''}`} data-entregable-id={item.id}>
      <div className="gw-ent__main">
        <span className="gw-list__title gw-ent__title">
          <ClampText text={item.nombre} />
        </span>
        {item.requisito !== '' && <ClampText text={item.requisito} className="gw-ent__req" />}
        {item.fuente !== '' && <ClampText text={item.fuente} lines={2} className="gw-muted gw-ent__source" />}
      </div>

      <select
        className="gw-select gw-input--sm gw-ent__responsable"
        aria-label={`Responsable de ${item.nombre}`}
        value={responsableVigente(item, equipo) ?? ''}
        onChange={(event) => onResponsable(event.target.value === '' ? null : event.target.value)}
      >
        <option value="">Sin responsable</option>
        {equipo.map((persona) => (
          <option key={persona.id} value={persona.id}>
            {persona.nombre}
          </option>
        ))}
      </select>

      <div className="gw-ent__date">
        {item.vencimiento !== null && <span className="gw-num">{formatDay(item.vencimiento)}</span>}
        <span className={plazo.tone === 'late' ? 'gw-ent__late' : plazo.tone === 'soon' ? 'gw-ent__soon' : 'gw-muted'}>{plazo.text}</span>
      </div>

      <select
        className={`gw-select gw-input--sm gw-ent__estado is-${item.estado}`}
        aria-label={`Estado de ${item.nombre}`}
        value={item.estado}
        onChange={(event) => onEstado(event.target.value as EstadoEntregable)}
      >
        {ESTADOS_ENTREGABLE.map((estado) => (
          <option key={estado} value={estado}>
            {ESTADO_ENTREGABLE_LABEL[estado]}
          </option>
        ))}
      </select>

      <OverflowMenu
        label={`Más acciones de ${item.nombre}`}
        items={[
          tareaId === null
            ? { label: 'Crear tarea en Gestión', icon: <ListTodo aria-hidden="true" />, onSelect: onCrearTarea }
            : { label: 'Ver tarea en Gestión', icon: <ListTodo aria-hidden="true" />, to: paths.gestionTarea(projectId, tareaId) },
          { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: onEditar },
          { label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, onSelect: onBorrar },
        ]}
      />
    </li>
  );
}

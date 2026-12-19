import { ListChecks, Plus, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useProject } from '../api/queries';
import { plural } from '../lib/format';
import { BoletasSection } from '../boleta/BoletasSection';
import { ProjectActions, ProjectNote } from '../project/ProjectLayout';
import { calcularAlertas, resumenCorto } from './alertas';
import { AlertasPanel } from './AlertasPanel';
import { Conexiones } from './Conexiones';
import { CronogramaSection } from './cronograma/CronogramaSection';
import { enfocarFila } from './cronograma/focus';
import { todayDay, type Day } from './dates';
import { ElegirDelDirectorio } from '../equipo/ElegirDelDirectorio';
import { agregarAlProyecto } from '../equipo/proyecto';
import { EquipoCard } from './EquipoCard';
import { FechasCard } from './FechasCard';
import { EntregaDialog, PersonaForm, TareaForm, type PersonaValues, type TareaValues } from './Forms';
import { ListaView } from './ListaView';
import { ConfirmDelete } from './Modal';
import {
  aceptarTarea,
  aceptarTodas,
  addPersona,
  addTarea,
  areasEnUso,
  newId,
  removePersona,
  removeTarea,
  setEstado,
  setFechas,
  updatePersona,
  updateTarea,
} from './model';
import { PersonasView } from './PersonasView';
import { PlantillaDialog } from './PlantillaDialog';
import { crearDesdePlantilla } from './plantilla';
import { textoSolicitud } from './solicitud';
import { useGestion } from './store';
import { CalendarioProyecto } from '../tablero/CalendarioProyecto';
import { KanbanView } from '../tablero/KanbanView';
import { useTareaDestacada } from './useTareaDestacada';
import type { TareaActions } from './TareaRow';
import { AREAS, type Clave, type Estado, type Persona, type Tarea } from './types';
import { SIN_FILTRO, type Filtro } from './vistas';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useGestionView } from '../assistant/views/gestion';
import './gestion.css';

type Vista = 'lista' | 'persona';

/** The views that come from the board: the kanban by state and the calendar of the project. */
type VistaTablero = 'tablero' | 'calendario';

const VISTAS: { id: Vista | VistaTablero; label: string }[] = [
  { id: 'lista', label: 'Lista' },
  { id: 'tablero', label: 'Tablero' },
  { id: 'calendario', label: 'Calendario' },
  { id: 'persona', label: 'Por persona' },
];

type Dialog =
  | { kind: 'tarea'; tarea: Tarea | null }
  | { kind: 'persona'; persona: Persona | null }
  | { kind: 'plantilla' }
  | { kind: 'entrega'; tarea: Tarea }
  | { kind: 'borrar-tarea'; tarea: Tarea }
  | { kind: 'borrar-persona'; persona: Persona };

type Notice = { tone: 'ok' | 'error'; text: string };

/**
 * The study of a tender as a project: key dates, the team, and the tasks with who prepares each one and by when.
 * Everything is saved in the browser, per project.
 */
export function GestionScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const { state, update } = useGestion(projectId);
  const [vista, setVista] = useState<Vista | VistaTablero>('lista');
  const [filtro, setFiltro] = useState<Filtro>(SIN_FILTRO);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // The task the cronograma sent us to, once the list is on screen.
  // An object, so going to the same task twice runs the effect twice.
  const [irA, setIrA] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (irA !== null) enfocarFila('data-tarea-id', irA.id);
  }, [irA]);
  useViewAgent(useGestionView(projectId, { agregarTarea: () => setDialog({ kind: 'tarea', tarea: null }) }));

  // Read at every render: the screen is only alive while someone looks at it.
  const today: Day = todayDay();
  const alertas = calcularAlertas(state, today);
  const areas = areasEnUso(state, AREAS);
  const propuestas = state.tareas.filter((tarea) => tarea.propuesta).length;
  const closeDialog = () => setDialog(null);
  useTareaDestacada(state.tareas.map((tarea) => tarea.id), vista === 'lista');

  async function copiar(tarea: Tarea) {
    const text = textoSolicitud(state, tarea, project.data?.name ?? '', today);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setNotice({ tone: 'error', text: 'No se pudo copiar la solicitud.' });
      return;
    }
    update((current) => aceptarTarea(tarea.estado === 'pendiente' ? setEstado(current, tarea.id, 'solicitada', today) : current, tarea.id));
    const persona = state.equipo.find((item) => item.id === tarea.responsableId);
    setNotice({
      tone: 'ok',
      text: `Solicitud copiada${persona ? `: pégala en un correo para ${persona.nombre}` : ''}.${tarea.estado === 'pendiente' ? ' La tarea pasó a Solicitada.' : ''}`,
    });
  }

  const actions: TareaActions = {
    onEstado: (tarea, estado: Estado) => {
      // Delivering needs the document, even if it is only its name.
      if (estado === 'entregada' && tarea.entregado.trim() === '') setDialog({ kind: 'entrega', tarea });
      else update((current) => setEstado(current, tarea.id, estado, today));
    },
    onCopiar: (tarea) => void copiar(tarea),
    onEditar: (tarea) => setDialog({ kind: 'tarea', tarea }),
    onBorrar: (tarea) => setDialog({ kind: 'borrar-tarea', tarea }),
    onAceptar: (tarea) => update((current) => aceptarTarea(current, tarea.id)),
  };

  function saveTarea(values: TareaValues) {
    const editing = dialog?.kind === 'tarea' ? dialog.tarea : null;
    if (editing) {
      update((current) => updateTarea(current, editing.id, values, today));
    } else {
      update((current) => addTarea(current, { ...values, id: newId('tarea'), propuesta: false, clave: null, estadoDesde: today }));
    }
    closeDialog();
  }

  function savePersona(values: PersonaValues) {
    const editing = dialog?.kind === 'persona' ? dialog.persona : null;
    if (editing) update((current) => updatePersona(current, editing.id, values));
    else update((current) => addPersona(current, { ...values, id: newId('persona') }));
    closeDialog();
  }

  function createFromTemplate(elegidas: { clave: Clave; fecha: Day }[]) {
    update((current) => crearDesdePlantilla(current, elegidas, today));
    setNotice({ tone: 'ok', text: `${plural(elegidas.length, 'tarea creada', 'tareas creadas')} como propuesta. Revísalas y acéptalas.` });
    closeDialog();
  }

  return (
    <>
      <ProjectActions
        compactItems={[
          { label: 'Nueva tarea', icon: <Plus aria-hidden="true" />, onSelect: () => setDialog({ kind: 'tarea', tarea: null }) },
          { label: 'Crear tareas típicas', icon: <Sparkles aria-hidden="true" />, onSelect: () => setDialog({ kind: 'plantilla' }) },
        ]}
      >
        <button type="button" className="gw-btn" onClick={() => setDialog({ kind: 'plantilla' })}>
          <Sparkles aria-hidden="true" />
          Crear tareas típicas
        </button>
        <button type="button" className="gw-btn gw-btn--primary" onClick={() => setDialog({ kind: 'tarea', tarea: null })}>
          <Plus aria-hidden="true" />
          Nueva tarea
        </button>
      </ProjectActions>
      <ProjectNote>{resumenCorto(state, today)}</ProjectNote>

      <AlertasPanel alertas={alertas} />

      <div className="gw-gest__top">
        <FechasCard fechas={state.fechas} onChange={(fechas) => update((current) => setFechas(current, fechas))} />
        <EquipoCard
          equipo={state.equipo}
          onAdd={() => setDialog({ kind: 'persona', persona: null })}
          onEdit={(persona) => setDialog({ kind: 'persona', persona })}
          onDelete={(persona) => setDialog({ kind: 'borrar-persona', persona })}
          action={<ElegirDelDirectorio equipo={state.equipo} onAgregar={(personas) => update((current) => agregarAlProyecto(current, personas))} />}
        />
      </div>

      <BoletasSection state={state} today={today} update={update} />

      <CronogramaSection
        projectId={projectId}
        state={state}
        today={today}
        onVerTarea={(tareaId) => {
          setVista('lista');
          setFiltro(SIN_FILTRO);
          setIrA({ id: tareaId });
        }}
      />

      <section className="gw-gest__tasks" aria-labelledby="gw-gest-tareas">
        <div className="gw-gest__tasks-head">
          <h2 id="gw-gest-tareas">Tareas</h2>
          <span className="gw-muted gw-num">{plural(state.tareas.length, 'tarea', 'tareas')}</span>
          {propuestas > 0 && (
            <span className="gw-gest__proposed">
              <span className="gw-badge gw-badge--outline">{plural(propuestas, 'propuesta', 'propuestas')}</span>
              <button type="button" className="gw-btn gw-btn--sm" onClick={() => update(aceptarTodas)}>
                Aceptar todas
              </button>
            </span>
          )}
          {state.tareas.length > 0 && (
            <div className="gw-segmented gw-gest__views" role="group" aria-label="Vista de las tareas">
              {VISTAS.map((item) => (
                <button key={item.id} type="button" aria-pressed={vista === item.id} onClick={() => setVista(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {notice && (
          <p role="status" className={notice.tone === 'error' ? 'gw-gest__notice is-error' : 'gw-gest__notice'}>
            {notice.text}
          </p>
        )}

        {state.tareas.length === 0 ? (
          <div className="gw-card gw-empty">
            <ListChecks aria-hidden="true" />
            <div>
              <h3>Todavía no hay tareas</h3>
              <p className="gw-muted">Parte con las tareas típicas de una licitación: se calculan hacia atrás desde el cierre y las ajustas después.</p>
            </div>
            <button type="button" className="gw-btn gw-btn--primary" onClick={() => setDialog({ kind: 'plantilla' })}>
              Crear tareas típicas
            </button>
          </div>
        ) : vista === 'tablero' ? (
          <KanbanView tareas={state.tareas} equipo={state.equipo} today={today} actions={actions} />
        ) : vista === 'calendario' ? (
          <CalendarioProyecto projectId={projectId} projectName={project.data?.name ?? ''} state={state} today={today} />
        ) : vista === 'lista' ? (
          <ListaView state={state} today={today} areas={areas} filtro={filtro} onFiltro={setFiltro} actions={actions} />
        ) : (
          <PersonasView state={state} today={today} />
        )}
      </section>

      <Conexiones projectId={projectId} />

      {dialog?.kind === 'tarea' && <TareaForm inicial={dialog.tarea} equipo={state.equipo} areas={areas} onSave={saveTarea} onClose={closeDialog} />}
      {dialog?.kind === 'persona' && <PersonaForm inicial={dialog.persona} areas={areas} onSave={savePersona} onClose={closeDialog} />}
      {dialog?.kind === 'plantilla' && (
        <PlantillaDialog
          cierre={state.fechas.cierre}
          tareas={state.tareas}
          onCierre={(cierre) => update((current) => setFechas(current, { ...current.fechas, cierre }))}
          onCreate={createFromTemplate}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'entrega' && (
        <EntregaDialog
          titulo={dialog.tarea.titulo}
          onClose={closeDialog}
          onConfirm={(entregado) => {
            const { tarea } = dialog;
            update((current) => setEstado(current, tarea.id, 'entregada', today, entregado));
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === 'borrar-tarea' && (
        <ConfirmDelete
          title="Borrar tarea"
          message={`¿Borrar la tarea «${dialog.tarea.titulo}»? No se puede deshacer.`}
          action="Borrar tarea"
          onClose={closeDialog}
          onConfirm={() => {
            const { tarea } = dialog;
            update((current) => removeTarea(current, tarea.id));
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === 'borrar-persona' && (
        <ConfirmDelete
          title="Borrar persona"
          message={personaMessage(dialog.persona, state.tareas)}
          action="Borrar persona"
          onClose={closeDialog}
          onConfirm={() => {
            const { persona } = dialog;
            update((current) => removePersona(current, persona.id));
            closeDialog();
          }}
        />
      )}
    </>
  );
}

function personaMessage(persona: Persona, tareas: readonly Tarea[]): string {
  const own = tareas.filter((tarea) => tarea.responsableId === persona.id).length;
  const tail = own === 0 ? '' : ` ${own === 1 ? 'Su tarea queda' : `Sus ${own} tareas quedan`} sin responsable.`;
  return `¿Borrar a ${persona.nombre} del equipo?${tail}`;
}

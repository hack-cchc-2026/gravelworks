import { Bell, Download, Pencil, Plus, Send, Trash2, Users } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { errorMessage } from '../api';
import { getCotizacionesStore } from '../cotizaciones/store';
import { formatDay, todayDay } from '../gestion/dates';
import { Modal, ConfirmDelete } from '../gestion/Modal';
import { getGestionStore } from '../gestion/store';
import { AREAS } from '../gestion/types';
import { plural } from '../lib/format';
import { OverflowMenu } from '../ui/OverflowMenu';
import { PageHeader } from '../ui/PageHeader';
import { AvisarATodosDialog, AvisoDialog } from './Avisos';
import { alertasContrato, cargaEquipo, estadoContrato, filtrarPorTipo, type CargaEquipo, type FiltroTipo } from './carga';
import { useProyectosGestion } from './datos';
import { importarContratistas, invitadosContratistas, nuevosContratistas } from './importar';
import { directorioDe } from './migracion';
import { addPersona, registrarAviso, removePersona, setYo, textoTarifa, textoUltimoAviso, updatePersona } from './modelo';
import { PersonaForm } from './PersonaForm';
import type { PersonaValues } from './validacion';
import { actualizarEnProyecto } from './proyecto';
import { estaGuardado, sincronizarEquipos } from './sincronizar';
import { getEquipoStore, newId, useEquipo } from './store';
import { CONTRATO_LABEL, TIPO_LABEL, type PersonaDirectorio } from './types';
import './equipo.css';

type Dialog =
  | { kind: 'persona'; persona: PersonaDirectorio | null }
  | { kind: 'aviso'; personaId: string }
  | { kind: 'todos' }
  | { kind: 'importar' }
  | { kind: 'borrar'; persona: PersonaDirectorio };

const FILTROS: { id: FiltroTipo; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'planta', label: 'Planta' },
  { id: 'contratista', label: 'Contratistas' },
];

/**
 * The people of the company, whatever the project: who they are, how they are hired, how much work each one has
 * across all the projects, and the notice of their pending tasks. Everything is kept in the browser.
 */
export function EquipoScreen() {
  const { state, update } = useEquipo();
  const { proyectos, cargando, error } = useProyectosGestion();
  const [filtro, setFiltro] = useState<FiltroTipo>('todos');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const yoId = useId();
  // Read at every render: the screen is only alive while someone looks at it.
  const today = todayDay();

  // Links the teams of the projects to the directory. It is safe to run again: when everything is linked it does nothing.
  useEffect(() => {
    if (proyectos.length === 0) return;
    sincronizarEquipos(getEquipoStore(), getGestionStore(), proyectos.map((proyecto) => proyecto.projectId));
  }, [proyectos]);

  const cargas = useMemo(() => cargaEquipo(state.personas, proyectos, today), [state.personas, proyectos, today]);
  const alertas = useMemo(() => alertasContrato(cargas, today), [cargas, today]);
  const visibles = useMemo(() => {
    const filtradas = filtrarPorTipo(cargas, filtro);
    // The active ones first; inside each group the order of the directory.
    return [...filtradas.filter((carga) => carga.persona.activo), ...filtradas.filter((carga) => !carga.persona.activo)];
  }, [cargas, filtro]);
  const conteo = (id: FiltroTipo) => filtrarPorTipo(cargas, id).length;
  const activasConPendientes = cargas.filter((carga) => carga.persona.activo && carga.abiertas.length > 0);
  const closeDialog = () => setDialog(null);

  function enEquipos(persona: PersonaDirectorio): number {
    return proyectos.filter((proyecto) => proyecto.state.equipo.some((miembro) => directorioDe(miembro, [persona]) !== undefined)).length;
  }

  function guardarPersona(values: PersonaValues) {
    const editing = dialog?.kind === 'persona' ? dialog.persona : null;
    if (editing === null) {
      update((current) => addPersona(current, { ...values, id: newId('dir') }));
    } else {
      const persona: PersonaDirectorio = { ...values, id: editing.id };
      update((current) => updatePersona(current, persona));
      // The teams of the projects that have it keep the same name, area and contact.
      const gestion = getGestionStore();
      for (const proyecto of proyectos) {
        if (!estaGuardado(proyecto.projectId)) continue;
        const next = actualizarEnProyecto(gestion.get(proyecto.projectId), persona);
        if (next !== gestion.get(proyecto.projectId)) gestion.set(proyecto.projectId, next);
      }
    }
    closeDialog();
  }

  function importar() {
    const todas = proyectos.flatMap((proyecto) => getCotizacionesStore().get(proyecto.projectId).requests);
    const nuevas = importarContratistas(state.personas, invitadosContratistas(todas), () => newId('dir')).slice(state.personas.length);
    if (nuevas.length > 0) update((current) => ({ ...current, personas: [...current.personas, ...nuevas] }));
    setNotice(nuevas.length === 0 ? 'No había empresas nuevas para importar.' : `${plural(nuevas.length, 'empresa importada', 'empresas importadas')} como contratistas. Completa su RUT, contrato y tarifa en «Editar».`);
    closeDialog();
  }

  const avisoPersona = dialog?.kind === 'aviso' ? cargas.find((carga) => carga.persona.id === dialog.personaId) : undefined;

  return (
    <div className="gw-page gw-dir">
      <PageHeader
        title="Equipo de la empresa"
        actions={
          <>
            <button type="button" className="gw-btn" onClick={() => setDialog({ kind: 'todos' })} disabled={cargando}>
              <Send aria-hidden="true" />
              Avisar a todos con pendientes
            </button>
            <button type="button" className="gw-btn" onClick={() => setDialog({ kind: 'importar' })} disabled={cargando}>
              <Download aria-hidden="true" />
              Importar de Cotizaciones
            </button>
            <button type="button" className="gw-btn gw-btn--primary" onClick={() => setDialog({ kind: 'persona', persona: null })}>
              <Plus aria-hidden="true" />
              Nueva persona
            </button>
          </>
        }
      />
      <p className="gw-muted gw-dir__lead">Personal de planta y contratistas, con las tareas que tiene cada uno en todos los proyectos. El equipo de cada proyecto se arma con estas personas.</p>

      {error != null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(error)}</span>
        </div>
      )}

      {notice && (
        <p role="status" className="gw-dir__notice">
          {notice}
        </p>
      )}

      {alertas.length > 0 && (
        <section className="gw-dir__alerts" aria-label="Alertas de contratos">
          {alertas.map((alerta) => (
            <p key={alerta.persona.id} className="gw-alert gw-alert--warning">
              <span>
                <strong>{alerta.persona.nombre}</strong>
                {alerta.terminado ? ` terminó su contrato el ${formatDay(alerta.termino)} y` : ` termina su contrato el ${formatDay(alerta.termino)} y`} tiene{' '}
                {plural(alerta.tareas.length, 'tarea abierta', 'tareas abiertas')}
                {alerta.terminado ? '.' : ' con fecha posterior.'}
              </span>
            </p>
          ))}
        </section>
      )}

      <div className="gw-dir__controls">
        <div className="gw-segmented" role="group" aria-label="Tipo de persona">
          {FILTROS.map((item) => (
            <button key={item.id} type="button" aria-pressed={filtro === item.id} onClick={() => setFiltro(item.id)}>
              {item.label} <span className="gw-num">{conteo(item.id)}</span>
            </button>
          ))}
        </div>
        <div className="gw-field gw-dir__yo">
          <label className="gw-label" htmlFor={yoId}>
            Quién soy
          </label>
          <select id={yoId} className="gw-select" value={state.yoId ?? ''} onChange={(event) => update((current) => setYo(current, event.target.value === '' ? null : event.target.value))}>
            <option value="">Elige tu nombre</option>
            {state.personas
              .filter((persona) => persona.activo)
              .map((persona) => (
                <option key={persona.id} value={persona.id}>
                  {persona.nombre}
                </option>
              ))}
          </select>
        </div>
      </div>

      {state.personas.length === 0 ? (
        <div className="gw-card gw-empty">
          <Users aria-hidden="true" />
          <div>
            <h2>Todavía no hay personas</h2>
            <p className="gw-muted">Agrega a tu equipo, o abre un proyecto con equipo en Gestión: sus personas se suman aquí solas.</p>
          </div>
          <button type="button" className="gw-btn gw-btn--primary" onClick={() => setDialog({ kind: 'persona', persona: null })}>
            Nueva persona
          </button>
        </div>
      ) : visibles.length === 0 ? (
        <div className="gw-card gw-empty gw-empty--compact">
          <p className="gw-muted">No hay {filtro === 'planta' ? 'personal de planta' : 'contratistas'} en el directorio.</p>
        </div>
      ) : (
        <ul className="gw-dir__list" aria-label="Personas del equipo">
          {visibles.map((carga) => (
            <PersonaCard
              key={carga.persona.id}
              carga={carga}
              today={today}
              cargando={cargando}
              soy={state.yoId === carga.persona.id}
              avisado={textoUltimoAviso(state.avisos[carga.persona.id])}
              proyectosEnEquipo={enEquipos(carga.persona)}
              onAvisar={() => setDialog({ kind: 'aviso', personaId: carga.persona.id })}
              onEditar={() => setDialog({ kind: 'persona', persona: carga.persona })}
              onBorrar={() => setDialog({ kind: 'borrar', persona: carga.persona })}
            />
          ))}
        </ul>
      )}

      {dialog?.kind === 'persona' && <PersonaForm inicial={dialog.persona} areas={areasDelDirectorio(state.personas)} onSave={guardarPersona} onClose={closeDialog} />}
      {dialog?.kind === 'aviso' && avisoPersona && (
        <AvisoDialog
          persona={avisoPersona.persona}
          tareas={avisoPersona.abiertas}
          today={today}
          onAvisado={(cuantas) => update((current) => registrarAviso(current, avisoPersona.persona.id, todayDay(), cuantas))}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'todos' && (
        <AvisarATodosDialog
          cargas={activasConPendientes}
          sinPendientes={cargas.filter((carga) => carga.persona.activo && carga.abiertas.length === 0).length}
          avisos={state.avisos}
          today={today}
          onAvisado={(personaId, cuantas) => update((current) => registrarAviso(current, personaId, todayDay(), cuantas))}
          onClose={closeDialog}
        />
      )}
      {dialog?.kind === 'importar' && <ImportarDialog proyectos={proyectos.map((proyecto) => proyecto.projectId)} directorio={state.personas} onConfirm={importar} onClose={closeDialog} />}
      {dialog?.kind === 'borrar' && (
        <ConfirmDelete
          title="Borrar persona"
          message={`¿Borrar a ${dialog.persona.nombre} del directorio? No se puede deshacer.`}
          action="Borrar persona"
          onClose={closeDialog}
          onConfirm={() => {
            const { persona } = dialog;
            update((current) => removePersona(current, persona.id));
            closeDialog();
          }}
        />
      )}
    </div>
  );
}

/** The usual areas and the ones people wrote in the directory. */
function areasDelDirectorio(personas: readonly PersonaDirectorio[]): string[] {
  const extra = new Set(personas.map((persona) => persona.area.trim()).filter((area) => area !== '' && !AREAS.some((fixed) => fixed === area)));
  return [...AREAS, ...extra];
}

type CardProps = {
  carga: CargaEquipo;
  today: string;
  cargando: boolean;
  soy: boolean;
  avisado: string;
  proyectosEnEquipo: number;
  onAvisar: () => void;
  onEditar: () => void;
  onBorrar: () => void;
};

function PersonaCard({ carga, today, cargando, soy, avisado, proyectosEnEquipo, onAvisar, onEditar, onBorrar }: CardProps) {
  const { persona } = carga;
  const contrato = estadoContrato(persona, today);
  const puedeBorrar = !cargando && proyectosEnEquipo === 0 && carga.abiertas.length === 0;
  const motivo = cargando
    ? 'Espera a que cargue la carga de trabajo.'
    : proyectosEnEquipo > 0
      ? `Está en el equipo de ${plural(proyectosEnEquipo, 'proyecto', 'proyectos')}: márcala como inactiva en «Editar».`
      : carga.abiertas.length > 0
        ? 'Tiene tareas abiertas.'
        : undefined;

  return (
    <li className={persona.activo ? 'gw-card gw-card--pad gw-dir__card' : 'gw-card gw-card--pad gw-dir__card is-inactive'} aria-label={persona.nombre}>
      <div className="gw-dir__card-head">
        <div className="gw-dir__card-title">
          <h2>{persona.nombre}</h2>
          <span className="gw-muted">{[persona.cargo, persona.area].filter((text) => text !== '' && text !== persona.nombre).join(' · ')}</span>
        </div>
        <div className="gw-dir__badges">
          <span className={persona.tipo === 'contratista' ? 'gw-badge gw-badge--info' : 'gw-badge'}>{TIPO_LABEL[persona.tipo]}</span>
          {!persona.activo && <span className="gw-badge gw-badge--outline">Inactiva</span>}
          {soy && <span className="gw-badge gw-badge--success">Eres tú</span>}
        </div>
        <OverflowMenu
          label={`Más acciones de ${persona.nombre}`}
          items={[
            { label: 'Editar', icon: <Pencil aria-hidden="true" />, onSelect: onEditar },
            { label: 'Borrar', icon: <Trash2 aria-hidden="true" />, danger: true, disabled: !puedeBorrar, title: motivo, onSelect: onBorrar },
          ]}
        />
      </div>

      <p className="gw-dir__contact">
        {persona.correo === '' && persona.telefono === '' ? <span className="gw-muted">Sin correo ni teléfono</span> : [persona.correo, persona.telefono].filter((text) => text !== '').join(' · ')}
      </p>

      {persona.tipo === 'contratista' && (
        <dl className="gw-dir__contract" aria-label={`Contrato de ${persona.nombre}`}>
          <div>
            <dt>Empresa</dt>
            <dd>{persona.empresa || 'Sin empresa'}{persona.rutEmpresa !== '' && ` · ${persona.rutEmpresa}`}</dd>
          </div>
          {persona.especialidad !== '' && (
            <div>
              <dt>Especialidad</dt>
              <dd>{persona.especialidad}</dd>
            </div>
          )}
          <div>
            <dt>Contrato</dt>
            <dd>
              {persona.contrato === null ? 'Sin definir' : CONTRATO_LABEL[persona.contrato]} · {textoTarifa(persona.tarifa, persona.tarifaUnidad)}
            </dd>
          </div>
          <div>
            <dt>Vigencia</dt>
            <dd>
              {persona.contratoDesde === null && persona.contratoHasta === null ? (
                'Sin fechas'
              ) : (
                <>
                  {persona.contratoDesde ? formatDay(persona.contratoDesde) : 'Sin inicio'} al {persona.contratoHasta ? formatDay(persona.contratoHasta) : 'sin término'}
                  {contrato === 'terminado' && <span className="gw-badge gw-badge--danger">Terminado</span>}
                  {contrato === 'por-iniciar' && <span className="gw-badge gw-badge--outline">Por iniciar</span>}
                  {contrato === 'vigente' && <span className="gw-badge gw-badge--success">Vigente</span>}
                </>
              )}
            </dd>
          </div>
        </dl>
      )}

      <div className="gw-dir__foot">
        <p className="gw-dir__load" aria-label={`Carga de ${persona.nombre}`}>
          {cargando ? (
            <span className="gw-muted">Calculando la carga</span>
          ) : (
            <>
              <span className="gw-badge">{plural(carga.abiertas.length, 'tarea abierta', 'tareas abiertas')}</span>
              {carga.vencidas.length > 0 && <span className="gw-badge gw-badge--danger">{plural(carga.vencidas.length, 'vencida', 'vencidas')}</span>}
              {carga.estaSemana.length > 0 && <span className="gw-badge gw-badge--warning">{plural(carga.estaSemana.length, 'vence esta semana', 'vencen esta semana')}</span>}
            </>
          )}
        </p>
        <span className="gw-muted gw-dir__aviso-info">{avisado}</span>
        <button type="button" className="gw-btn gw-btn--sm" aria-label={`Avisar a ${persona.nombre}`} onClick={onAvisar} disabled={cargando}>
          <Bell aria-hidden="true" />
          Avisar
        </button>
      </div>
    </li>
  );
}

type ImportarProps = { proyectos: readonly string[]; directorio: readonly PersonaDirectorio[]; onConfirm: () => void; onClose: () => void };

/** Asks before adding the companies invited to the specialty requests of Cotizaciones as contractors. */
function ImportarDialog({ proyectos, directorio, onConfirm, onClose }: ImportarProps) {
  const nuevas = useMemo(() => {
    const solicitudes = proyectos.flatMap((projectId) => getCotizacionesStore().get(projectId).requests);
    return nuevosContratistas(directorio, invitadosContratistas(solicitudes));
  }, [proyectos, directorio]);
  return (
    <Modal
      title="Importar de Cotizaciones"
      alert
      onClose={onClose}
      foot={
        <>
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose} autoFocus>
            Cancelar
          </button>
          <button type="button" className="gw-btn gw-btn--primary" disabled={nuevas.length === 0} onClick={onConfirm}>
            {nuevas.length === 0 ? 'Importar' : `Importar ${plural(nuevas.length, 'empresa', 'empresas')}`}
          </button>
        </>
      }
    >
      {nuevas.length === 0 ? (
        <p>No hay empresas nuevas: todas las que invitaste a pedir cotizaciones de una especialidad ya están en el directorio.</p>
      ) : (
        <>
          <p>Las empresas que invitaste a cotizar una especialidad se agregan al directorio como contratistas. Después completas su RUT, contrato y tarifa.</p>
          <ul className="gw-dir__import" aria-label="Empresas que se importan">
            {nuevas.map((invitado) => (
              <li key={invitado.nombre}>
                <strong>{invitado.nombre}</strong>
                <span className="gw-muted">{[invitado.especialidad, invitado.contacto].filter((text) => text !== '').join(' · ')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}

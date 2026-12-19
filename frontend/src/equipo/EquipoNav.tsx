import { Bell, Users, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { paths } from '../app/paths';
import { formatDay, relativeDay, todayDay } from '../gestion/dates';
import { plural } from '../lib/format';
import { plazoDe, tareasPorPersona } from './carga';
import { contadorCampana } from './campana';
import { useProyectosGestion } from './datos';
import { setYo } from './modelo';
import { useEquipo } from './store';

/**
 * The two things of the company team in the top bar: the link to the directory and the bell with the tasks of whoever
 * uses the app. The bell only reads; the one thing it saves is who the person is.
 */
export function EquipoNav() {
  return (
    <>
      <NavLink to={paths.directorio()} className={({ isActive }) => (isActive ? 'gw-icon-btn gw-equipo-nav is-active' : 'gw-icon-btn gw-equipo-nav')} aria-label="Equipo de la empresa" title="Equipo de la empresa">
        <Users aria-hidden="true" />
      </NavLink>
      <Campana />
    </>
  );
}

/** Tasks of the popover before «Ver todo en Equipo». */
const MAX_TAREAS = 5;

/** The bell: late tasks plus the ones due today of the person chosen as «quién soy». */
export function Campana() {
  const { state, update } = useEquipo();
  const yo = state.personas.find((persona) => persona.id === state.yoId) ?? null;
  // Until someone says who they are, the bell asks for nothing: no project is read.
  const { proyectos } = useProyectosGestion(yo !== null);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const titleId = useId();
  const selectId = useId();
  const today = todayDay();

  const mias = useMemo(() => (yo ? (tareasPorPersona([yo], proyectos).get(yo.id) ?? []) : []), [yo, proyectos]);
  const contador = contadorCampana(mias, today);
  const urgentes = mias.filter((item) => ['vencida', 'hoy'].includes(plazoDe(item.tarea, today)));
  const label = yo === null ? 'Mis tareas: elige quién eres' : `Mis tareas: ${plural(contador.vencidas, 'vencida', 'vencidas')} y ${contador.hoy} para hoy`;

  useEffect(() => {
    if (!open) return;
    popover.current?.focus();
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    // Capture: the editor also listens to Escape (back to the select tool) and must not get this one.
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <div className="gw-menu-anchor" ref={root}>
      <button ref={button} type="button" className="gw-icon-btn gw-campana" aria-label={label} title={label} aria-expanded={open} aria-controls={open ? popoverId : undefined} onClick={() => setOpen((current) => !current)}>
        <Bell aria-hidden="true" />
        {contador.total > 0 && (
          <span className="gw-campana__count" data-testid="campana-count" aria-hidden="true">
            {contador.total > 99 ? '99+' : contador.total}
          </span>
        )}
      </button>
      {open && (
        <div id={popoverId} ref={popover} className="gw-menu gw-menu--end gw-menu--wide gw-campana__popover" role="dialog" aria-labelledby={titleId} tabIndex={-1}>
          <div className="gw-menu__head">
            <h2 id={titleId} className="gw-menu__title">
              Mis tareas
            </h2>
            <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar mis tareas" onClick={close}>
              <X aria-hidden="true" />
            </button>
          </div>
          <div className="gw-campana__body">
            {yo === null ? (
              <div className="gw-field">
                <label className="gw-label" htmlFor={selectId}>
                  Quién soy
                </label>
                {state.personas.some((persona) => persona.activo) ? (
                  <select id={selectId} className="gw-select" value="" onChange={(event) => update((current) => setYo(current, event.target.value === '' ? null : event.target.value))}>
                    <option value="">Elige tu nombre</option>
                    {state.personas
                      .filter((persona) => persona.activo)
                      .map((persona) => (
                        <option key={persona.id} value={persona.id}>
                          {persona.nombre}
                        </option>
                      ))}
                  </select>
                ) : (
                  <p className="gw-muted">El directorio está vacío. Ábrelo en Equipo para agregar personas.</p>
                )}
                <p className="gw-muted">Se recuerda en este navegador y sirve para contarte las tareas vencidas y las de hoy.</p>
              </div>
            ) : (
              <>
                <p className="gw-campana__who">
                  <strong>{yo.nombre}</strong>
                  <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => update((current) => setYo(current, null))}>
                    No soy yo
                  </button>
                </p>
                {urgentes.length === 0 ? (
                  <p className="gw-muted">No tienes tareas vencidas ni para hoy.</p>
                ) : (
                  <ul className="gw-campana__list" aria-label="Tareas vencidas y para hoy">
                    {urgentes.slice(0, MAX_TAREAS).map(({ projectId, proyecto, tarea }) => (
                      <li key={`${projectId}:${tarea.id}`}>
                        <Link to={paths.gestionTarea(projectId, tarea.id)} onClick={() => setOpen(false)}>
                          {tarea.titulo || 'Tarea sin título'}
                        </Link>
                        <span className={plazoDe(tarea, today) === 'vencida' ? 'gw-campana__late' : 'gw-muted'}>
                          {proyecto} · {tarea.fecha ? `${formatDay(tarea.fecha)}, ${relativeDay(today, tarea.fecha)}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {urgentes.length > MAX_TAREAS && <p className="gw-muted">Y {plural(urgentes.length - MAX_TAREAS, 'más', 'más')}.</p>}
              </>
            )}
            <Link to={paths.directorio()} className="gw-btn gw-btn--block" onClick={() => setOpen(false)}>
              Ver el equipo
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

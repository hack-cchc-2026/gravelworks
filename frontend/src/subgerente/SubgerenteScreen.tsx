import { Bot, CalendarClock, CalendarDays, CalendarPlus, CheckCheck, ChevronDown, CircleCheck, ClipboardCheck, Copy, Flame, Inbox, Mail, Plug, Settings2, TriangleAlert, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { OPEN_HELP_EVENT } from '../help/HelpButton';
import { formatDay, relativeDay } from '../gestion/dates';
import { plural } from '../lib/format';
import { OverflowMenu } from '../ui/OverflowMenu';
import { StatCard, StatGrid } from '../ui/StatGrid';
import { AccionCard } from './AccionCard';
import { mailtoUrl } from './ejecutar';
import { autonomiaEncendida, setAutonomia, getAlmacenSubgerente, useEstadoSubgerente, type Hecha } from './estado';
import { proyectosEnRiesgo } from './portada';
import { asuntoResumen, icsDelSubgerente, textoResumenDelDia } from './resumenDia';
import { AREA_LABEL, AREAS, type Accion, type Area } from './types';
import { useSubgerente } from './useSubgerente';
import './subgerente.css';
import { EmptyState } from '../ui/EmptyState';

function saludo(ahora: Date): string {
  const hora = ahora.getHours();
  return hora < 12 ? 'Buenos días' : hora < 20 ? 'Buenas tardes' : 'Buenas noches';
}

function descargar(nombre: string, tipo: string, contenido: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}

type Aviso = { texto: string; deshacer?: () => void };

/** «Lo que viene» shows the next ones; the rest is one click away, so the widget stays short. */
const VENIDEROS_A_LA_VISTA = 5;

/** La portada: lo que hizo solo el agente, lo que necesita que apruebes y lo que viene. */
export function SubgerenteScreen() {
  const [params, setParams] = useSearchParams();
  const [ahora] = useState(() => new Date());
  const projectId = params.get('proyecto') ?? '';
  const areaParam = AREAS.find((area) => area === params.get('area'));
  const [area, setArea] = useState<Area | ''>(areaParam ?? '');
  const [todas, setTodas] = useState(false);
  const [todosVenideros, setTodosVenideros] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const sub = useSubgerente({ filtros: { projectId: projectId || undefined, area: area || undefined } });
  const { portada, hoy, estado } = sub;
  const proyectoId = useId();
  const areaId = useId();
  const visto = useRef(false);

  // Abrir la portada es verlas: las urgentes dejan de ser «nuevas».
  useEffect(() => {
    if (sub.cargando || visto.current) return;
    visto.current = true;
    sub.marcarVistas();
  }, [sub, sub.cargando]);

  const enRiesgo = useMemo(() => proyectosEnRiesgo(portada.pendientes), [portada.pendientes]);
  const lista = todas ? portada.pendientes : portada.delDia;
  const accionId = params.get('accion');
  const elegida = lista.find((accion) => accion.id === accionId);
  const visibles = elegida ? [elegida, ...lista.filter((accion) => accion !== elegida)] : lista;
  const hechoHoy = portada.hechasHoy.length + portada.hechasSolo.filter((hecha) => hecha.dia === hoy).length;
  const textoResumen = textoResumenDelDia({ hoy, pendientes: portada.pendientes, hechasSolo: portada.hechasSolo, venideros: sub.venideros });

  const aprobar = (accion: Accion, edicion: Parameters<typeof sub.aprobar>[1]) => {
    const hecha = sub.aprobar(accion, edicion);
    if (hecha === null) {
      setAviso({ texto: 'No pude hacerlo: el módulo no aceptó el cambio. Revisa y vuelve a intentar.' });
      return;
    }
    const texto: Record<Accion['ejecutar']['tipo'], string> = {
      mailto: 'Abrí tu correo con el borrador. El envío lo haces tú.',
      copiar: 'Copié el borrador. Pégalo donde corresponda: no se envió nada.',
      agendar: 'Anoté la fecha en tu calendario (.ics).',
      'crear-tarea': 'Creé la tarea en Gestión.',
      'crear-consulta': 'Registré la consulta en Pendientes, sin enviarla.',
      link: 'Abrí la pestaña donde se resuelve.',
    };
    setAviso({ texto: texto[accion.ejecutar.tipo], deshacer: hecha.deshacer ? () => sub.deshacer(hecha) : undefined });
  };

  return (
    <div className="gw-sub">
      <header className="gw-sub__head">
        <h1 className="gw-sub__title">
          {saludo(ahora)}.{' '}
          {portada.delDia.length === 0
            ? 'Hoy no tengo nada que proponerte.'
            : portada.restantes.length > 0
              ? `Hoy te propongo ${portada.delDia.length} de ${portada.pendientes.length}.`
              : `Hoy te propongo ${portada.delDia.length === 1 ? '1 cosa' : `${portada.delDia.length} cosas`}.`}
        </h1>

      </header>

      <StatGrid label="Cifras del día">
        <StatCard icon={<Flame />} label={portada.porPrioridad[1] === 1 ? 'urgente' : 'urgentes'} value={portada.porPrioridad[1]} tone={portada.porPrioridad[1] > 0 ? 'danger' : undefined} />
        <StatCard icon={<Inbox />} label="por aprobar" value={portada.pendientes.length} />
        <StatCard icon={<CalendarClock />} label={sub.venideros.length === 1 ? 'vence en 7 días' : 'vencen en 7 días'} value={sub.venideros.length} />
        <StatCard icon={<CircleCheck />} label="hecho hoy" value={hechoHoy} />
      </StatGrid>

      <div className="gw-sub__toolbar" role="group" aria-label="Filtros y resumen">
        <div className="gw-sub__filters">
          <label htmlFor={proyectoId}>Proyecto</label>
          <select
            id={proyectoId}
            className="gw-select"
            value={projectId}
            onChange={(event) => setParams(event.target.value ? { proyecto: event.target.value } : {}, { replace: true })}
          >
            <option value="">Todos</option>
            {sub.proyectos.map((proyecto) => (
              <option key={proyecto.id} value={proyecto.id}>
                {proyecto.nombre}
              </option>
            ))}
          </select>
          <label htmlFor={areaId}>Área</label>
          <select id={areaId} className="gw-select" value={area} onChange={(event) => setArea(event.target.value as Area | '')}>
            <option value="">Todas</option>
            {portada.areas.map((item) => (
              <option key={item} value={item}>
                {AREA_LABEL[item]}
              </option>
            ))}
          </select>
        </div>
        <OverflowMenu
          label="Compartir el día"
          items={[
            { label: 'Resumen del día por correo', icon: <Mail aria-hidden="true" />, href: mailtoUrl({ asunto: asuntoResumen(hoy), cuerpo: textoResumen }) },
            {
              label: 'Copiar el resumen',
              icon: <Copy aria-hidden="true" />,
              onSelect: () => void navigator.clipboard?.writeText(textoResumen).then(() => setAviso({ texto: 'Copié el resumen del día.' })),
            },
            {
              label: 'Vencimientos en el calendario (.ics)',
              icon: <CalendarPlus aria-hidden="true" />,
              onSelect: () => descargar(`agente-${hoy}.ics`, 'text/calendar;charset=utf-8', icsDelSubgerente({ eventos: sub.eventos, agenda: estado.agenda, pendientes: portada.pendientes, ahora: new Date() })),
            },
          ]}
        />
      </div>

      {aviso && (
        <div className="gw-sub__notice" role="status">
          <span>{aviso.texto}</span>
          {aviso.deshacer && (
            <button
              type="button"
              className="gw-btn gw-btn--text gw-btn--sm"
              onClick={() => {
                aviso.deshacer?.();
                setAviso({ texto: 'Lo deshice.' });
              }}
            >
              <Undo2 aria-hidden="true" />
              Deshacer
            </button>
          )}
          <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setAviso(null)}>
            Cerrar
          </button>
        </div>
      )}

      <div className="gw-sub__widgets">
        <section className="gw-sub__widget gw-sub__widget--main" aria-labelledby="sub-aprobacion">
          <WidgetHead icon={<ClipboardCheck />} id="sub-aprobacion" title="Necesito tu aprobación" count={visibles.length} of={portada.pendientes.length} />
          {visibles.length === 0 ? (
            sub.cargando ? (
              <div className="gw-sub__loading" aria-busy="true" aria-label="Cargando">
                <span className="gw-skeleton gw-skeleton--text" />
                <span className="gw-skeleton gw-skeleton--text" />
              </div>
            ) : (
              <p className="gw-muted">Nada pendiente con estos filtros.</p>
            )
          ) : (
            <div className="gw-sub__list">
              {visibles.map((accion) => (
                <AccionCard
                  key={accion.id}
                  accion={accion}
                  hoy={hoy}
                  alAprobar={aprobar}
                  alPosponer={(item) => {
                    sub.posponer(item);
                    setAviso({ texto: 'La pospuse hasta mañana.', deshacer: () => sub.quitarPosposicion(item) });
                  }}
                  alDescartar={(item) => {
                    sub.descartar(item);
                    setAviso({ texto: 'La descarté.' });
                  }}
                />
              ))}
            </div>
          )}
          {portada.restantes.length > 0 && (
            <button type="button" className="gw-btn gw-btn--text gw-btn--sm gw-sub__widget-link" onClick={() => setTodas((actual) => !actual)} aria-expanded={todas}>
              <ChevronDown aria-hidden="true" />
              {todas ? 'Ver solo lo más importante' : `Ver ${plural(portada.restantes.length, 'propuesta más', 'propuestas más')}`}
            </button>
          )}
        </section>

        <div className="gw-sub__side">
          <section className="gw-card gw-card--pad gw-sub__widget" aria-labelledby="sub-riesgo">
            <WidgetHead icon={<TriangleAlert />} id="sub-riesgo" title="Proyectos en riesgo" count={enRiesgo.length} />
            {enRiesgo.length === 0 ? (
              sub.cargando ? (
              <div className="gw-sub__loading" aria-busy="true" aria-label="Cargando">
                <span className="gw-skeleton gw-skeleton--text" />
                <span className="gw-skeleton gw-skeleton--text" />
              </div>
            ) : (
              <p className="gw-muted">Ninguno con urgentes hoy.</p>
            )
            ) : (
              <ul className="gw-sub__rows" aria-label="Proyectos en riesgo">
                {enRiesgo.map(({ proyecto, urgentes, primera }) => (
                  <li key={proyecto.id} className="gw-sub__row">
                    <span className="gw-sub__row-text">
                      <strong>{proyecto.nombre}</strong>
                      <span className="gw-muted">Lo primero: {primera.titulo.charAt(0).toLowerCase() + primera.titulo.slice(1)}.</span>
                    </span>
                    <span className="gw-badge gw-badge--danger">{plural(urgentes, 'urgente', 'urgentes')}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="gw-card gw-card--pad gw-sub__widget" aria-labelledby="sub-viene">
            <WidgetHead icon={<CalendarClock />} id="sub-viene" title="Lo que viene" count={sub.venideros.length} />
            {sub.venideros.length === 0 ? (
              <EmptyState plain>Sin vencimientos en 7 días.</EmptyState>
            ) : (
              <ul className="gw-sub__rows">
                {(todosVenideros ? sub.venideros : sub.venideros.slice(0, VENIDEROS_A_LA_VISTA)).map((item) => (
                  <li key={`${item.id}`} className="gw-sub__row">
                    <span className="gw-sub__row-text">
                      {item.to ? <Link to={item.to}>{item.titulo}</Link> : <span>{item.titulo}</span>}
                      <span className="gw-muted">{item.proyecto}</span>
                    </span>
                    <span className="gw-sub__soon-day" title={formatDay(item.dia)}>
                      <CalendarDays aria-hidden="true" />
                      {relativeDay(hoy, item.dia)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {sub.venideros.length > VENIDEROS_A_LA_VISTA && (
              <button type="button" className="gw-btn gw-btn--text gw-btn--sm gw-sub__widget-link" onClick={() => setTodosVenideros((actual) => !actual)} aria-expanded={todosVenideros}>
                <ChevronDown aria-hidden="true" />
                {todosVenideros ? 'Ver solo los próximos' : `Ver ${plural(sub.venideros.length - VENIDEROS_A_LA_VISTA, 'vencimiento más', 'vencimientos más')}`}
              </button>
            )}
          </section>

          <section className="gw-card gw-card--pad gw-sub__widget" aria-labelledby="sub-hice">
            <WidgetHead icon={<Bot />} id="sub-hice" title="Mientras no estabas hice esto" count={portada.hechasSolo.length} />
            {portada.hechasSolo.length === 0 ? (
              <p className="gw-muted">Nada todavía.</p>
            ) : (
              <ul className="gw-sub__rows">
                {portada.hechasSolo.map((hecha) => (
                  <HechaFila key={hecha.id} hecha={hecha} alDeshacer={() => sub.deshacer(hecha)} />
                ))}
              </ul>
            )}
            <Autonomia />
          </section>

          <section className="gw-card gw-card--pad gw-sub__widget" aria-labelledby="sub-hecho">
            <WidgetHead icon={<CheckCheck />} id="sub-hecho" title="Ya hecho hoy" count={portada.hechasHoy.length} />
            {portada.hechasHoy.length === 0 ? (
              <EmptyState plain>Todavía no apruebas nada hoy.</EmptyState>
            ) : (
              <ul className="gw-sub__rows">
                {portada.hechasHoy.map((hecha) => (
                  <HechaFila key={hecha.id} hecha={hecha} alDeshacer={hecha.deshacer ? () => sub.deshacer(hecha) : undefined} />
                ))}
              </ul>
            )}
          </section>

          <McpCard />
        </div>
      </div>
    </div>
  );
}

/** The head of a widget: its title and how many items it has. */
function WidgetHead({ id, title, count, of, icon }: { id: string; title: string; count: number; of?: number; icon?: ReactNode }) {
  return (
    <div className="gw-sub__widget-head">
      {icon && <span className="gw-sub__widget-icon" aria-hidden="true">{icon}</span>}
      <h2 id={id}>{title}</h2>
      {/* «9 de 52» when the widget shows part of what it has: the same figure as the title of the page. */}
      {count > 0 && <span className="gw-badge gw-num">{of !== undefined && of > count ? `${count} de ${of}` : count}</span>}
    </div>
  );
}

function HechaFila({ hecha, alDeshacer }: { hecha: Hecha; alDeshacer?: () => void }) {
  return (
    <li className="gw-sub__row">
      <span className="gw-sub__row-text">
        <strong>{hecha.titulo}</strong>
        <span className="gw-muted">
          {hecha.proyecto.nombre}. {hecha.porque}
        </span>
      </span>
      {alDeshacer && (
        <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={alDeshacer}>
          <Undo2 aria-hidden="true" />
          Deshacer
        </button>
      )}
    </li>
  );
}

/** «Qué hace solo»: la autonomía de bajo riesgo, por área. Por defecto está encendida. */
function Autonomia() {
  const { estado } = useEstadoSubgerente();
  const almacen = getAlmacenSubgerente();
  return (
    <details className="gw-sub__auto">
      <summary>
        <Settings2 aria-hidden="true" />
        Qué hace solo
      </summary>
      <ul>
        {AREAS.map((area) => (
          <li key={area}>
            <label>
              <input type="checkbox" checked={autonomiaEncendida(estado, area)} onChange={(event) => almacen.update((actual) => setAutonomia(actual, area, event.target.checked))} />
              {AREA_LABEL[area]}
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Revit y AutoCAD no se replican: se trabajan por el MCP de GravelWorks. La app no puede saber si está conectado. */
function McpCard() {
  return (
    <section className="gw-card gw-card--pad gw-sub__widget" aria-labelledby="sub-mcp">
      <div className="gw-sub__widget-head">
        <h2 id="sub-mcp">Revit y AutoCAD</h2>
      </div>
      <p className="gw-muted">Por el MCP de GravelWorks, desde Claude Desktop o Claude Code.</p>
      <button type="button" className="gw-btn gw-btn--text gw-btn--sm gw-sub__widget-link" onClick={() => window.dispatchEvent(new Event(OPEN_HELP_EVENT))}>
        <Plug aria-hidden="true" />
        Cómo conectarlo
      </button>
    </section>
  );
}

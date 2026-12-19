import { CalendarDays, CalendarPlus, ChevronDown, Copy, Mail, Plug, Settings2, Sparkles, Undo2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { OPEN_HELP_EVENT } from '../help/HelpButton';
import { formatDay, relativeDay } from '../gestion/dates';
import { plural } from '../lib/format';
import { AccionCard } from './AccionCard';
import { mailtoUrl } from './ejecutar';
import { autonomiaEncendida, setAutonomia, getAlmacenSubgerente, useEstadoSubgerente, type Hecha } from './estado';
import { proyectosEnRiesgo } from './portada';
import { asuntoResumen, icsDelSubgerente, textoResumenDelDia } from './resumenDia';
import { AREA_LABEL, AREAS, type Accion, type Area } from './types';
import { useSubgerente } from './useSubgerente';
import './subgerente.css';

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

/** La portada: lo que hizo solo el agente, lo que necesita que apruebes y lo que viene. */
export function SubgerenteScreen() {
  const [params, setParams] = useSearchParams();
  const [ahora] = useState(() => new Date());
  const projectId = params.get('proyecto') ?? '';
  const areaParam = AREAS.find((area) => area === params.get('area'));
  const [area, setArea] = useState<Area | ''>(areaParam ?? '');
  const [todas, setTodas] = useState(false);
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
  const visibles = todas ? portada.pendientes : portada.delDia;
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
        <p className="gw-sub__kicker">
          <Sparkles aria-hidden="true" />
          Agente
        </p>
        <h1 className="gw-sub__title">
          {saludo(ahora)}.{' '}
          {portada.delDia.length === 0
            ? 'Hoy no tengo nada que proponerte.'
            : `Hoy te propongo ${portada.delDia.length === 1 ? '1 cosa' : `${portada.delDia.length} cosas`}.`}
        </h1>
        {enRiesgo.length > 0 ? (
          <ul className="gw-sub__risk" aria-label="Proyectos en riesgo">
            {enRiesgo.map(({ proyecto, urgentes, primera }) => (
              <li key={proyecto.id}>
                <strong>{proyecto.nombre}</strong>: {plural(urgentes, 'urgente', 'urgentes')}. Lo primero: {primera.titulo.charAt(0).toLowerCase() + primera.titulo.slice(1)}.
              </li>
            ))}
          </ul>
        ) : (
          <p className="gw-muted">{sub.cargando ? 'Estoy revisando tus proyectos.' : 'Ningún proyecto tiene urgentes hoy.'}</p>
        )}
      </header>

      <div className="gw-sub__toolbar" role="group" aria-label="Filtros y resumen">
        <div className="gw-sub__filters">
          <label htmlFor={proyectoId}>Proyecto</label>
          <select
            id={proyectoId}
            className="gw-input"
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
          <select id={areaId} className="gw-input" value={area} onChange={(event) => setArea(event.target.value as Area | '')}>
            <option value="">Todas</option>
            {portada.areas.map((item) => (
              <option key={item} value={item}>
                {AREA_LABEL[item]}
              </option>
            ))}
          </select>
        </div>
        <div className="gw-sub__share">
          <a className="gw-btn" href={mailtoUrl({ asunto: asuntoResumen(hoy), cuerpo: textoResumen })}>
            <Mail aria-hidden="true" />
            Resumen del día por correo
          </a>
          <button type="button" className="gw-btn" onClick={() => void navigator.clipboard?.writeText(textoResumen).then(() => setAviso({ texto: 'Copié el resumen del día.' }))}>
            <Copy aria-hidden="true" />
            Copiar el resumen
          </button>
          <button
            type="button"
            className="gw-btn"
            onClick={() => descargar(`agente-${hoy}.ics`, 'text/calendar;charset=utf-8', icsDelSubgerente({ eventos: sub.eventos, agenda: estado.agenda, pendientes: portada.pendientes, ahora: new Date() }))}
          >
            <CalendarPlus aria-hidden="true" />
            Vencimientos en el calendario (.ics)
          </button>
        </div>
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

      <section className="gw-sub__section" aria-labelledby="sub-hice">
        <h2 id="sub-hice">Mientras no estabas hice esto</h2>
        {portada.hechasSolo.length === 0 ? (
          <p className="gw-muted">Todavía no hice nada solo. Lo de bajo riesgo que ocurre dentro de la app, como anotar una fecha en tu calendario, lo hago al abrir la app y lo ves aquí con su «Deshacer».</p>
        ) : (
          <ul className="gw-sub__done">
            {portada.hechasSolo.map((hecha) => (
              <HechaFila key={hecha.id} hecha={hecha} alDeshacer={() => sub.deshacer(hecha)} />
            ))}
          </ul>
        )}
        <Autonomia />
      </section>

      <section className="gw-sub__section" aria-labelledby="sub-aprobacion">
        <h2 id="sub-aprobacion">Necesito tu aprobación</h2>
        {visibles.length === 0 ? (
          <p className="gw-muted">{sub.cargando ? 'Cargando.' : 'No tengo nada pendiente con estos filtros.'}</p>
        ) : (
          <div className="gw-sub__list">
            {visibles.map((accion, index) => (
              <AccionCard
                key={accion.id}
                accion={accion}
                hoy={hoy}
                abierta={index === 0}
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
          <button type="button" className="gw-btn" onClick={() => setTodas((actual) => !actual)} aria-expanded={todas}>
            <ChevronDown aria-hidden="true" />
            {todas ? 'Ver solo lo más importante' : `Ver ${plural(portada.restantes.length, 'propuesta más', 'propuestas más')}`}
          </button>
        )}
      </section>

      <section className="gw-sub__section" aria-labelledby="sub-viene">
        <h2 id="sub-viene">Lo que viene</h2>
        {sub.venideros.length === 0 ? (
          <p className="gw-muted">No hay vencimientos en los próximos 7 días.</p>
        ) : (
          <ul className="gw-sub__soon">
            {sub.venideros.map((item) => (
              <li key={`${item.id}`}>
                <CalendarDays aria-hidden="true" />
                <span className="gw-sub__soon-day">
                  {formatDay(item.dia)} <span className="gw-muted">({relativeDay(hoy, item.dia)})</span>
                </span>
                {item.to ? <Link to={item.to}>{item.titulo}</Link> : <span>{item.titulo}</span>}
                <span className="gw-muted">{item.proyecto}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="gw-sub__section" aria-labelledby="sub-hecho">
        <h2 id="sub-hecho">Ya hecho hoy</h2>
        {portada.hechasHoy.length === 0 ? (
          <p className="gw-muted">Todavía no apruebas nada hoy.</p>
        ) : (
          <ul className="gw-sub__done">
            {portada.hechasHoy.map((hecha) => (
              <HechaFila key={hecha.id} hecha={hecha} alDeshacer={hecha.deshacer ? () => sub.deshacer(hecha) : undefined} />
            ))}
          </ul>
        )}
      </section>

      <McpCard />
    </div>
  );
}

function HechaFila({ hecha, alDeshacer }: { hecha: Hecha; alDeshacer?: () => void }) {
  return (
    <li className="gw-sub__done-row">
      <div>
        <strong>{hecha.titulo}</strong>
        <p className="gw-muted">
          {hecha.proyecto.nombre}. {hecha.porque}
        </p>
      </div>
      {alDeshacer && (
        <button type="button" className="gw-btn gw-btn--sm" onClick={alDeshacer}>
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
      <p className="gw-muted">Solo hago lo de bajo riesgo que ocurre dentro de la app y se puede deshacer. Lo que sale a un tercero, cambia un precio o toca plazos y dinero siempre espera tu aprobación. Apágalo por área si prefieres aprobarlo todo.</p>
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
    <section className="gw-card gw-card--pad gw-sub__mcp" aria-labelledby="sub-mcp">
      <h2 id="sub-mcp">
        <Plug aria-hidden="true" />
        Revit y AutoCAD, por el MCP de GravelWorks
      </h2>
      <p>
        No replicamos lo que hacen Revit o AutoCAD: tu agente los usa por sus servidores MCP de Autodesk y, por el de GravelWorks, lee tus partidas y cantidades y crea partidas con tu confirmación. Se conecta desde Claude Desktop o Claude Code, y esta pantalla no puede ver si ya lo hiciste.
      </p>
      <button type="button" className="gw-btn" onClick={() => window.dispatchEvent(new Event(OPEN_HELP_EVENT))}>
        Cómo conectarlo, en la Ayuda
      </button>
    </section>
  );
}

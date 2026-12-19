import { CircleCheck, ClipboardCheck } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useRevisionView } from '../assistant/views/revision';
import { paths } from '../app/paths';
import { formatDay } from '../gestion/dates';
import { plural } from '../lib/format';
import { usePendientesState } from '../pendientes/store';
import { ProjectFilters, ProjectNote } from '../project/ProjectLayout';
import { diffDays, todayDay } from '../resumen/days';
import { campoDe, useEscritor } from './escritor';
import { SupuestoCard, InconsistenciaCard } from './HallazgoCards';
import { enlaceDe } from './enlaces';
import { RangosCard } from './RangosCard';
import { MODULO_LABEL, GRAVEDADES, GRAVEDAD_LABEL, type Gravedad, type Hallazgo, type Modulo } from './types';
import { useRevision } from './useRevision';
import './revision.css';

type Filtro = { modulo: Modulo | ''; gravedad: Gravedad | '' };

const passes = (hallazgo: Hallazgo, filtro: Filtro): boolean =>
  (filtro.modulo === '' || hallazgo.origen.modulo === filtro.modulo) && (filtro.gravedad === '' || hallazgo.gravedad === filtro.gravedad);

/**
 * What does not add up in the project and what the app assumes, with a question for the mandante for each assumption.
 * Everything is rebuilt from what the modules hold; the person only decides what to do with each assumption.
 */
export function RevisionScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useRevisionView(projectId));
  const { revision, supuestos, state, cierre, isLoading, error, refetch } = useRevision(projectId);
  const pendientes = usePendientesState(projectId);
  const guardar = useEscritor(projectId);
  const [filtro, setFiltro] = useState<Filtro>({ modulo: '', gravedad: '' });
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  if (error !== null) {
    return (
      <div className="gw-alert" role="alert">
        <span>{errorMessage(error)}</span>
        <button type="button" className="gw-btn" onClick={refetch}>
          Reintentar
        </button>
      </div>
    );
  }
  if (isLoading || !revision || !supuestos) {
    return (
      <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando la revisión">
        {[0, 1].map((i) => (
          <div key={i} className="gw-list__row">
            <span className="gw-skeleton gw-skeleton--text" style={{ width: `${60 - i * 12}%` }} />
          </div>
        ))}
      </div>
    );
  }

  const modulos = [...new Set([...revision.inconsistencias, ...revision.supuestos].map((item) => item.origen.modulo))];
  const inconsistencias = revision.inconsistencias.filter((item) => passes(item, filtro));
  const abiertos = supuestos.items.filter((item) => (item.estado === 'abierto' || item.estado === 'preguntado') && passes(item.supuesto, filtro));
  const resueltos = supuestos.items.filter((item) => item.estado === 'resuelto' && passes(item.supuesto, filtro));
  const descartados = supuestos.items.filter((item) => item.estado === 'descartado' && passes(item.supuesto, filtro));
  const { cuenta } = supuestos;
  const faltan = cierre !== null ? diffDays(todayDay(), cierre) : null;

  async function agregar(supuesto: Hallazgo & { tipo: 'supuesto' }) {
    const consultaId = pendientes.addCustom(supuesto.pregunta);
    if (consultaId === null) return;
    state.preguntar(supuesto.id, consultaId);
    setNotice({ tone: 'ok', text: 'Pregunta agregada a Pendientes. Cuando la respondas allí, este supuesto se resuelve.' });
  }

  async function yaLoSe(supuesto: Hallazgo & { tipo: 'supuesto' }, texto: string): Promise<string | null> {
    const guardado = await guardar(supuesto, texto);
    if (!guardado.ok) return guardado.error;
    state.resolver(supuesto.id, supuesto.dato.kind === 'nota' ? texto.trim() : undefined);
    setNotice({ tone: 'ok', text: supuesto.dato.kind === 'nota' ? 'Anotado en la revisión.' : `Guardado. ${campoDe(supuesto).destino}` });
    return null;
  }

  return (
    <div className="gw-rev">
      <ProjectNote>
        <span className="gw-pend__summary">
          {revision.inconsistencias.length === 0 ? 'Sin inconsistencias' : plural(revision.inconsistencias.length, 'inconsistencia', 'inconsistencias')}
          {', '}
          {plural(cuenta.abiertos, 'supuesto abierto', 'supuestos abiertos')}
        </span>
      </ProjectNote>

      <ProjectFilters>
        <div className="gw-filters">
          <select
            className="gw-select gw-input--sm"
            aria-label="Filtrar por módulo"
            value={filtro.modulo}
            onChange={(event) => setFiltro({ ...filtro, modulo: event.target.value as Modulo | '' })}
          >
            <option value="">Todos los módulos</option>
            {modulos.map((modulo) => (
              <option key={modulo} value={modulo}>
                {MODULO_LABEL[modulo]}
              </option>
            ))}
          </select>
          <select
            className="gw-select gw-input--sm"
            aria-label="Filtrar por gravedad"
            value={filtro.gravedad}
            onChange={(event) => setFiltro({ ...filtro, gravedad: event.target.value as Gravedad | '' })}
          >
            <option value="">Todas las gravedades</option>
            {GRAVEDADES.map((gravedad) => (
              <option key={gravedad} value={gravedad}>
                Gravedad {GRAVEDAD_LABEL[gravedad].toLowerCase()}
              </option>
            ))}
          </select>
          {(filtro.modulo !== '' || filtro.gravedad !== '') && (
            <button type="button" className="gw-btn gw-btn--text gw-btn--sm" onClick={() => setFiltro({ modulo: '', gravedad: '' })}>
              Quitar filtros
            </button>
          )}
        </div>
      </ProjectFilters>

      <section className="gw-rev__section" aria-labelledby="gw-rev-inconsistencias">
        <div className="gw-rev__section-head">
          <h2 id="gw-rev-inconsistencias">Inconsistencias</h2>
          <span className="gw-muted">Lo que no cuadra entre los datos del proyecto.</span>
        </div>
        {inconsistencias.length === 0 ? (
          <Vacio titulo={revision.inconsistencias.length === 0 ? 'No hay inconsistencias' : 'Ninguna con estos filtros'}>
            {revision.inconsistencias.length === 0 ? 'Con lo que hay cargado, los datos del proyecto cuadran entre sí.' : 'Quita los filtros para ver las demás.'}
          </Vacio>
        ) : (
          <ol className="gw-rev__list" aria-label="Inconsistencias">
            {inconsistencias.map((item) => (
              <InconsistenciaCard key={item.id} item={item} to={enlaceDe(projectId, item)} />
            ))}
          </ol>
        )}
      </section>

      <section className="gw-rev__section" aria-labelledby="gw-rev-supuestos">
        <div className="gw-rev__section-head">
          <h2 id="gw-rev-supuestos">Supuestos y preguntas</h2>
          <span className="gw-muted">Lo que la aplicación da por cierto y no está respaldado.</span>
        </div>
        <div className="gw-card gw-card--pad gw-rev__goal">
          <ul className="gw-rev__figures" aria-label="Estado de los supuestos">
            <li>
              <strong className="gw-num">{cuenta.abiertos}</strong> {cuenta.abiertos === 1 ? 'supuesto abierto' : 'supuestos abiertos'}
            </li>
            <li>
              <strong className="gw-num">{cuenta.preguntados}</strong> {cuenta.preguntados === 1 ? 'ya preguntado' : 'ya preguntados'}
            </li>
            <li>
              <strong className="gw-num">{cuenta.resueltos}</strong> {cuenta.resueltos === 1 ? 'resuelto' : 'resueltos'}
            </li>
          </ul>
          <p className="gw-muted">
            Meta: bajar los supuestos antes del cierre
            {cierre !== null && faltan !== null && (faltan >= 0 ? `, el ${formatDay(cierre)} (${faltan === 0 ? 'hoy' : plural(faltan, 'día', 'días')})` : `; el cierre fue el ${formatDay(cierre)}`)}.
            Cada supuesto trae la pregunta para el mandante.
          </p>
          {notice && (
            <p role="status" className={notice.tone === 'error' ? 'gw-rev__notice is-error' : 'gw-rev__notice'}>
              {notice.text}{' '}
              {notice.text.startsWith('Pregunta') && <Link to={paths.pendientes(projectId)}>Ver Pendientes</Link>}
            </p>
          )}
        </div>
        {abiertos.length === 0 ? (
          <Vacio titulo={cuenta.abiertos === 0 ? 'No quedan supuestos abiertos' : 'Ninguno con estos filtros'}>
            {cuenta.abiertos === 0 ? 'Todo lo que la aplicación asumía está respondido, anotado o descartado.' : 'Quita los filtros para ver los demás.'}
          </Vacio>
        ) : (
          <ol className="gw-rev__list" aria-label="Supuestos abiertos">
            {abiertos.map(({ supuesto, estado }) => (
              <SupuestoCard
                key={supuesto.id}
                item={supuesto}
                estado={estado}
                to={enlaceDe(projectId, supuesto)}
                pendientesTo={paths.pendientes(projectId)}
                onAgregar={() => agregar(supuesto)}
                onDescartar={() => state.descartar(supuesto.id)}
                onYaLoSe={(texto) => yaLoSe(supuesto, texto)}
              />
            ))}
          </ol>
        )}
        {resueltos.length > 0 && (
          <Plegable titulo="Resueltos" cantidad={resueltos.length}>
            {resueltos.map(({ supuesto }) => (
              <SupuestoCard key={supuesto.id} item={supuesto} estado="resuelto" to={enlaceDe(projectId, supuesto)} pendientesTo={paths.pendientes(projectId)} />
            ))}
          </Plegable>
        )}
        {descartados.length > 0 && (
          <Plegable titulo="Descartados" cantidad={descartados.length}>
            {descartados.map(({ supuesto }) => (
              <SupuestoCard key={supuesto.id} item={supuesto} estado="descartado" to={enlaceDe(projectId, supuesto)} pendientesTo={paths.pendientes(projectId)} onRestaurar={() => state.restaurar(supuesto.id)} />
            ))}
          </Plegable>
        )}
      </section>

      <RangosCard rangos={state.rangos} onChange={state.setRangos} />
    </div>
  );
}

function Vacio({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="gw-card gw-empty gw-empty--compact">
      {titulo.startsWith('No ') ? <CircleCheck aria-hidden="true" /> : <ClipboardCheck aria-hidden="true" />}
      <div>
        <h3>{titulo}</h3>
        <p className="gw-muted">{children}</p>
      </div>
    </div>
  );
}

function Plegable({ titulo, cantidad, children }: { titulo: string; cantidad: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button type="button" className="gw-btn gw-btn--text" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
        {titulo} <span className="gw-badge">{cantidad}</span>
      </button>
      {open && (
        <ol id={id} className="gw-rev__list" aria-label={titulo}>
          {children}
        </ol>
      )}
    </div>
  );
}

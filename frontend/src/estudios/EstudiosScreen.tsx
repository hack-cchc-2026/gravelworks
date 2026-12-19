import { ChevronRight, ClipboardList } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../api';
import { paths } from '../app/paths';
import { ESTADO_LABEL, ESTADOS, isEstado } from '../cartera/store';
import { ProjectsViewTabs } from '../publicos/ViewTabs';
import { AvanceAreas, LeyendaAreas } from './AvanceAreas';
import { cierreTexto, cifras, estaAbierto, filtrar, formatAvance, ordenar, SIN_FILTROS, SIN_INICIAR, type FilaEstudio, type Filtros } from './estudios';
import { isTipo, TIPO_LABEL, TIPOS } from './tipos';
import { useFilasEstudios } from './useFilasEstudios';
import './estudios.css';
import '../screens/screens.css';

/** Every study of the team in one list: what it is, who asked for it, where it stands, when it closes and how far it has got. */
export function EstudiosScreen() {
  const { projects, filas, today } = useFilasEstudios();
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const numeros = cifras(filas, today);
  const shown = ordenar(filtrar(filas, filtros));
  const filtering = filtros.tipo !== null || filtros.estado !== null;

  return (
    <div className="gw-page">
      <div className="gw-page__head">
        <h1>Proyectos</h1>
      </div>

      <ProjectsViewTabs />

      {projects.isSuccess && filas.length > 0 && (
        <>
          <ul className="gw-cartera__figures gw-estudios__figures" aria-label="Cifras de los estudios">
            <Cifra label="Estudios en curso" value={numeros.enCurso} />
            <Cifra label="Cierres en 14 días" value={numeros.cierres} />
            <Cifra label="Permisos en trámite" value={numeros.permisosEnTramite} />
            <Cifra label="Adjudicadas en el año" value={numeros.adjudicadasEnElAnio} />
          </ul>
          <Filtros filtros={filtros} onChange={setFiltros} onClear={() => setFiltros(SIN_FILTROS)} showClear={filtering} />
          <LeyendaAreas />
        </>
      )}

      {projects.isPending && (
        <div className="gw-card gw-list" aria-busy="true" aria-label="Cargando estudios">
          {[0, 1, 2].map((i) => (
            <div key={i} className="gw-list__row">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: `${40 - i * 8}%` }} />
            </div>
          ))}
        </div>
      )}

      {projects.isError && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(projects.error)}</span>
          <button type="button" className="gw-btn" onClick={() => projects.refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {projects.isSuccess && filas.length === 0 && (
        <div className="gw-card gw-empty">
          <ClipboardList aria-hidden="true" />
          <div>
            <h2>Todavía no hay estudios</h2>
            <p className="gw-muted">Cada proyecto que crees aparece aquí, con su tipo, su estado y su avance.</p>
          </div>
        </div>
      )}

      {projects.isSuccess && filas.length > 0 && shown.length === 0 && (
        <div className="gw-card gw-empty">
          <ClipboardList aria-hidden="true" />
          <div>
            <h2>Ningún estudio coincide</h2>
            <p className="gw-muted">Cambia o quita los filtros para ver los demás.</p>
          </div>
        </div>
      )}

      {shown.length > 0 && (
        <ul className="gw-card gw-list" aria-label="Estudios">
          {shown.map((fila) => (
            <EstudioRow key={fila.projectId} fila={fila} today={today} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Cifra({ label, value }: { label: string; value: number }) {
  return (
    <li className="gw-card gw-cartera__figure gw-estudios__figure">
      <span className="gw-num gw-cartera__value">{value}</span>
      <span className="gw-muted">{label}</span>
    </li>
  );
}

function EstudioRow({ fila, today }: { fila: FilaEstudio; today: string }) {
  const id = useId();
  const avance = formatAvance(fila.total);
  const sinIniciar = avance === SIN_INICIAR;
  return (
    <li>
      <Link
        to={paths.resumen(fila.projectId)}
        className="gw-list__row gw-list__row--link gw-estudio-row"
        aria-labelledby={`${id}-name`}
        aria-describedby={`${id}-meta`}
      >
        <span className="gw-estudio-row__main">
          <span id={`${id}-name`} className="gw-estudio-row__name">
            {fila.nombre}
          </span>
          <span id={`${id}-meta`} className="gw-estudio-row__meta gw-muted">
            <span>{TIPO_LABEL[fila.tipo]}</span>
            {fila.mandante !== '' && <span>{fila.mandante}</span>}
            {fila.ejemplo && <span className="gw-badge gw-badge--outline">Ejemplo</span>}
          </span>
        </span>
        <span className="gw-estudio-row__estado">
          <span className={fila.estado === 'adjudicada' ? 'gw-badge gw-badge--success' : 'gw-badge'}>{ESTADO_LABEL[fila.estado]}</span>
        </span>
        <span
          className={
            estaAbierto(fila.estado) && fila.dias !== null && fila.dias >= 0 && fila.dias <= 14
              ? 'gw-num gw-estudio-row__cierre is-near'
              : 'gw-num gw-estudio-row__cierre'
          }
        >
          <span className="gw-estudio-row__caption gw-muted">Cierre o vencimiento</span>
          {cierreTexto(fila, today)}
        </span>
        <span className="gw-estudio-row__avance">
          <span className={sinIniciar ? 'gw-estudio-row__total gw-muted' : 'gw-num gw-estudio-row__total'}>
            <span className="gw-sr-only">Avance total: </span>
            {avance}
          </span>
          <AvanceAreas porArea={fila.porArea} />
        </span>
        <ChevronRight aria-hidden="true" />
      </Link>
    </li>
  );
}

function Filtros({
  filtros,
  showClear,
  onChange,
  onClear,
}: {
  filtros: Filtros;
  showClear: boolean;
  onChange: (filtros: Filtros) => void;
  onClear: () => void;
}) {
  const id = useId();
  return (
    <div className="gw-cartera__filters" role="group" aria-label="Filtros de estudios">
      <div className="gw-field">
        <label className="gw-label" htmlFor={`${id}-tipo`}>
          Tipo
        </label>
        <select
          id={`${id}-tipo`}
          className="gw-select"
          value={filtros.tipo ?? ''}
          onChange={(event) =>
            onChange({
              ...filtros,
              tipo: isTipo(event.target.value) || event.target.value === 'sin-definir' ? (event.target.value as Filtros['tipo']) : null,
            })
          }
        >
          <option value="">Todos</option>
          {TIPOS.map((tipo) => (
            <option key={tipo} value={tipo}>
              {TIPO_LABEL[tipo]}
            </option>
          ))}
          <option value="sin-definir">{TIPO_LABEL['sin-definir']}</option>
        </select>
      </div>
      <div className="gw-field">
        <label className="gw-label" htmlFor={`${id}-estado`}>
          Estado
        </label>
        <select
          id={`${id}-estado`}
          className="gw-select"
          value={filtros.estado ?? ''}
          onChange={(event) =>
            onChange({
              ...filtros,
              estado: isEstado(event.target.value) ? event.target.value : null,
            })
          }
        >
          <option value="">Todos</option>
          {ESTADOS.map((estado) => (
            <option key={estado} value={estado}>
              {ESTADO_LABEL[estado]}
            </option>
          ))}
        </select>
      </div>
      {showClear && (
        <button type="button" className="gw-btn gw-btn--text" onClick={onClear}>
          Quitar filtros
        </button>
      )}
    </div>
  );
}

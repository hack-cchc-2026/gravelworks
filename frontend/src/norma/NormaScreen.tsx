import { ExternalLink, FileSearch, ShieldCheck } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { paths } from '../app/paths';
import { plural } from '../lib/format';
import { useViewAgent } from '../assistant/viewAgent/registry';
import { useNormaView } from '../assistant/views/norma';
import { ProjectNote } from '../project/ProjectLayout';
import { evaluar, resultadosDelTema, type Estado, type Resultado } from './evaluate';
import { ARTICULOS, DESTINOS, DESTINO_LABEL, OGUC_PDF, REGLAS, TEMAS, TEMA_LABEL, type Destino } from './rules';
import { useNorma } from './useNorma';
import './norma.css';

export const AVISO_NORMA = 'Revisión orientativa: no reemplaza la revisión de un profesional ni de la DOM';
export const FUENTE_NORMA = 'Texto consolidado de la OGUC publicado por el MINVU, actualizado al D.S. N.º 68, D.O. 02.10.2026.';

const ESTADO_LABEL: Record<Estado, string> = {
  cumple: 'Cumple',
  no_cumple: 'No cumple',
  no_verificable: 'No verificable con este plano',
  no_aplica: 'No aplica',
};

const ESTADO_BADGE: Record<Estado, string> = {
  cumple: 'gw-badge gw-badge--success',
  no_cumple: 'gw-badge gw-badge--danger',
  no_verificable: 'gw-badge gw-badge--warning',
  no_aplica: 'gw-badge gw-badge--outline',
};

/**
 * The rules of the OGUC against one sheet: how many the plan meets, which it does not and how to fix them, and which
 * it cannot answer. Nothing is a percentage: what cannot be checked is counted apart, never as met.
 */
export function NormaScreen() {
  const { projectId = '' } = useParams();
  useViewAgent(useNormaView(projectId));
  const view = useNorma(projectId);
  const { page, conditions, measurements, destino } = view;
  const revision = useMemo(() => evaluar({ destino, conditions, measurements }), [destino, conditions, measurements]);
  const { resumen } = revision;
  const noAplican = revision.resultados.filter((r) => r.estado === 'no_aplica');
  const listo = !view.isLoading && view.error === null;

  return (
    <>
      <ProjectNote>{`${REGLAS.length} reglas sobre ${ARTICULOS} artículos de la OGUC`}</ProjectNote>

      {view.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(view.error)}</span>
          <button type="button" className="gw-btn" onClick={view.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {listo && page === null && (
        <div className="gw-card gw-empty">
          <FileSearch aria-hidden="true" />
          <div>
            <h2>Todavía no hay hojas para revisar</h2>
            <p className="gw-muted">Sube un plano y mide en él: aquí se compara lo medido con las reglas de la OGUC.</p>
          </div>
          <Link to={paths.project(projectId)} className="gw-btn">
            Ver las hojas
          </Link>
        </div>
      )}

      {page !== null && (
        <>
          <div className="gw-norma__controls">
            <div className="gw-field">
              <label className="gw-label" htmlFor="gw-norma-hoja">
                Hoja a revisar
              </label>
              <select
                id="gw-norma-hoja"
                className="gw-select gw-input--sm"
                value={page.id}
                onChange={(event) => view.selectPage(event.target.value)}
              >
                {view.pages.map((sheet) => (
                  <option key={sheet.id} value={sheet.id}>
                    {sheet.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="gw-field">
              <label className="gw-label" htmlFor="gw-norma-destino">
                Tipo de edificación
              </label>
              <select
                id="gw-norma-destino"
                className="gw-select gw-input--sm"
                value={destino ?? ''}
                onChange={(event) => view.setDestino(DESTINOS.find((d) => d === event.target.value) ?? null)}
              >
                <option value="">Sin indicar</option>
                {DESTINOS.map((d: Destino) => (
                  <option key={d} value={d}>
                    {DESTINO_LABEL[d]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {view.isLoading && (
            <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando la revisión de norma">
              <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
            </div>
          )}

          {listo && (
            <>
              <section className="gw-card gw-norma__score" aria-label="Resultado de la revisión">
                <div className="gw-norma__headline">
                  <ShieldCheck aria-hidden="true" />
                  <p className="gw-norma__verdict gw-num">
                    {destino === null ? (
                      <>Elige el tipo de edificación para ver cuántas reglas cumples</>
                    ) : resumen.verificables === 0 ? (
                      <>Ninguna regla se puede verificar con este plano</>
                    ) : (
                      <>
                        <strong>{resumen.cumplen}</strong> de <strong>{resumen.verificables}</strong> cumplen
                      </>
                    )}
                  </p>
                </div>
                {destino !== null && (
                  <ul className="gw-norma__counts" aria-label="Detalle del resultado">
                    <li className={resumen.noCumplen > 0 ? 'gw-norma__count is-fail' : 'gw-norma__count'}>
                      <span className="gw-num">{resumen.noCumplen}</span> no {resumen.noCumplen === 1 ? 'cumple' : 'cumplen'}
                    </li>
                    <li className="gw-norma__count">
                      <span className="gw-num">{resumen.noVerificables}</span> no{' '}
                      {resumen.noVerificables === 1 ? 'verificable' : 'verificables'} con este plano
                    </li>
                    {resumen.noAplican > 0 && (
                      <li className="gw-norma__count is-soft">
                        <span className="gw-num">{resumen.noAplican}</span> no {resumen.noAplican === 1 ? 'aplica' : 'aplican'}
                      </li>
                    )}
                  </ul>
                )}
                {destino === null && (
                  <p className="gw-norma__hint">
                    El plano no dice para qué es el edificio y de eso depende qué reglas te alcanzan: sin ese dato ninguna se puede juzgar.
                  </p>
                )}
                <p className="gw-norma__aviso">{AVISO_NORMA}.</p>
              </section>

              {TEMAS.map((tema) => {
                const resultados = resultadosDelTema(revision.resultados, tema).filter((r) => r.estado !== 'no_aplica');
                if (resultados.length === 0) return null;
                return (
                  <section key={tema} className="gw-norma__group" aria-labelledby={`gw-norma-${tema}`}>
                    <h2 id={`gw-norma-${tema}`} className="gw-norma__group-title">
                      {TEMA_LABEL[tema]} <span className="gw-muted gw-num">{plural(resultados.length, 'regla', 'reglas')}</span>
                    </h2>
                    <ul className="gw-card gw-list gw-norma__list" aria-label={TEMA_LABEL[tema]}>
                      {resultados.map((resultado) => (
                        <ReglaRow key={resultado.regla.id} resultado={resultado} />
                      ))}
                    </ul>
                  </section>
                );
              })}

              {noAplican.length > 0 && (
                <details className="gw-norma__skipped">
                  <summary>{plural(noAplican.length, 'regla no aplica', 'reglas no aplican')} a este tipo de edificación</summary>
                  <ul className="gw-card gw-list gw-norma__list">
                    {noAplican.map((resultado) => (
                      <ReglaRow key={resultado.regla.id} resultado={resultado} />
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}

          <p className="gw-norma__fuente gw-muted">
            {FUENTE_NORMA} {REGLAS.length} reglas sobre {ARTICULOS} artículos. Los valores salen de las partidas con formas en la hoja:
            dimensiones de la partida, no del recinto.{' '}
            <a href={OGUC_PDF} target="_blank" rel="noreferrer">
              Ver el texto oficial
            </a>
            .
          </p>
        </>
      )}
    </>
  );
}

function ReglaRow({ resultado }: { resultado: Resultado }) {
  const { regla, estado } = resultado;
  return (
    <li className={`gw-list__row gw-norma__row is-${estado.replace('_', '-')}`}>
      <div className="gw-norma__state">
        <span className={ESTADO_BADGE[estado]}>{ESTADO_LABEL[estado]}</span>
      </div>
      <div className="gw-norma__main">
        <p className="gw-norma__title">{regla.titulo}</p>
        <p className="gw-norma__article">
          <a
            href={regla.fuente}
            target="_blank"
            rel="noreferrer"
            aria-label={`${regla.articulo}, texto oficial del MINVU (se abre en otra pestaña)`}
          >
            {regla.articulo}
            <ExternalLink aria-hidden="true" />
          </a>
          <span className="gw-muted"> · exige {resultado.exigido}</span>
        </p>
        {resultado.medido !== null && (
          <p className="gw-norma__measured">
            <span className="gw-muted">La partida dice:</span> {resultado.medido}
          </p>
        )}
        <p className={estado === 'no_verificable' ? 'gw-norma__detail is-reason' : 'gw-norma__detail'}>{resultado.detalle}</p>
        {resultado.resolver !== null && (
          <p className="gw-norma__fix">
            <strong>Cómo resolverlo:</strong> {resultado.resolver}
          </p>
        )}
        <details className="gw-norma__quote">
          <summary>Texto de la norma</summary>
          <blockquote>«{regla.cita}»</blockquote>
          <p className="gw-muted">
            Alcance: {regla.alcance}. Dato que la verifica: {regla.dato}.
          </p>
        </details>
      </div>
    </li>
  );
}

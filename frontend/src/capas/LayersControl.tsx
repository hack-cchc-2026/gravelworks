import { Layers } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import type { Page } from '../api/types';
import { paths } from '../app/paths';
import { keepFocus } from '../editor/keepFocus';
import { PlanZoomContext } from '../editor/zoomContext';
import { useAlignStore } from './alignStore';
import { NO_VERIFICABLE } from './cruces';
import { DISCIPLINE_COLOR, DISCIPLINE_LABEL, DISCIPLINES, isDiscipline } from './disciplines';
import { useCruces, useOverlays } from './useCapasView';
import './capas.css';

const STATE_TEXT = { cumple: 'Cumple', descuadra: 'No cuadra', no_verificable: NO_VERIFICABLE } as const;

/**
 * «Capas» in the plan rail: the specialty of this sheet and the sheets of the other specialties of the same level,
 * laid over it. Each layer is shown or hidden, has its opacity and its alignment (two points, like the levels of the
 * building) and its colour with its name. Measuring on a layer is done on its own sheet.
 */
export function LayersControl({ page }: { page: Page }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  const { sheets, current } = useOverlays(page.project_id, page.id);
  const aligning = useAlignStore((state) => state.pageId);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (sheets.size < 2 || !current) return null;
  return (
    <div className="gw-menu-anchor">
      <button
        ref={button}
        type="button"
        className="gw-viewer__tool gw-viewer__tool--icon"
        aria-label="Capas"
        title="Capas: las hojas de otras especialidades sobre esta"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? popoverId : undefined}
        aria-pressed={aligning !== null}
        onMouseDown={keepFocus}
        onClick={() => setOpen((value) => !value)}
      >
        <Layers aria-hidden="true" />
      </button>
      {open && <LayersPanel id={popoverId} page={page} />}
    </div>
  );
}

function LayersPanel({ id, page }: { id: string; page: Page }) {
  const { sheets, capas, current, base, members } = useOverlays(page.project_id, page.id);
  const align = useAlignStore();
  const zoom = useContext(PlanZoomContext);
  const [removing, setRemoving] = useState<string | null>(null);
  const routed = useInRouterContext();
  const isBase = current?.discipline === 'arquitectura';
  const cruces = useCruces(page.project_id, isBase);
  const inGroup = new Set([base?.page.id, ...members.map((m) => m.page.id), page.id]);
  const others = [...sheets.values()].filter((sheet) => !inGroup.has(sheet.page.id) && sheet.discipline !== 'arquitectura');
  const architecture = [...sheets.values()].filter((sheet) => sheet.discipline === 'arquitectura');
  if (!current) return null;
  const hallazgos = cruces.data?.hallazgos ?? [];

  return (
    <div id={id} className="gw-menu gw-menu--end gw-scale__popover gw-capas" role="dialog" aria-label="Capas">
      <div className="gw-capas__field">
        <label htmlFor={`${id}-disc`}>Especialidad de esta hoja</label>
        <select id={`${id}-disc`} className="gw-select gw-input--sm" value={current.discipline} onChange={(event) => isDiscipline(event.target.value) && capas.patchSheet(page.id, { discipline: event.target.value })}>
          {DISCIPLINES.map((discipline) => (
            <option key={discipline} value={discipline}>
              {DISCIPLINE_LABEL[discipline]}
            </option>
          ))}
        </select>
        {current.suggested && <p className="gw-hint">Sugerida por el nombre de la hoja. Cámbiala si no es esa.</p>}
      </div>

      {!isBase && (
        <div className="gw-capas__field">
          <label htmlFor={`${id}-base`}>Hoja de arquitectura del mismo nivel</label>
          <select id={`${id}-base`} className="gw-select gw-input--sm" value={current.baseId ?? ''} onChange={(event) => capas.patchSheet(page.id, { baseId: event.target.value || null })}>
            <option value="">Ninguna</option>
            {architecture.map((sheet) => (
              <option key={sheet.page.id} value={sheet.page.id}>
                {sheet.page.name}
              </option>
            ))}
          </select>
          {base && <p className="gw-hint">La arquitectura se ve debajo. La alineación se hace desde la hoja de arquitectura.</p>}
        </div>
      )}

      {align.pageId !== null && isBase && (
        <p className="gw-capas__steps" role="status">
          {['Haz clic en un punto reconocible de la capa (un cruce de ejes).', 'Ahora haz clic en el mismo punto de la arquitectura.', 'Haz clic en un segundo punto de la capa, lejos del primero.', 'Y en el mismo punto de la arquitectura.'][align.points.length]}{' '}
          <button type="button" className="gw-btn gw-btn--sm" onClick={align.cancel}>
            Cancelar
          </button>
        </p>
      )}

      <section aria-label="Capas sobre esta hoja">
        <h3 className="gw-group-title">{isBase ? 'Capas sobre esta hoja' : 'Hojas del mismo nivel'}</h3>
        {members.length === 0 && <p className="gw-hint">No hay otras hojas de este nivel. Si una hoja es de otra especialidad, elígela abajo.</p>}
        <ul className="gw-capas__list">
          {members.map((sheet) => {
            const isArq = sheet.discipline === 'arquitectura';
            const placement = sheet.refs.length >= 2;
            return (
              <li key={sheet.page.id} className="gw-capas__row">
                <label className="gw-capas__head">
                  <input type="checkbox" checked={sheet.visible} onChange={(event) => capas.patchSheet(sheet.page.id, { visible: event.target.checked })} aria-label={`Mostrar ${sheet.page.name}`} />
                  <span className="gw-swatch" style={{ '--swatch': DISCIPLINE_COLOR[sheet.discipline] } as CSSProperties} aria-hidden="true" />
                  <span className="gw-capas__name">
                    <strong>{DISCIPLINE_LABEL[sheet.discipline]}</strong>
                    <span className="gw-muted"> · {sheet.page.name}</span>
                  </span>
                </label>
                <label className="gw-capas__opacity">
                  <span>Opacidad</span>
                  <input type="range" min={0.1} max={1} step={0.05} value={sheet.opacity} aria-label={`Opacidad de ${sheet.page.name}`} onChange={(event) => capas.patchSheet(sheet.page.id, { opacity: Number(event.target.value) })} />
                </label>
                {!isArq && (
                  <div className="gw-capas__actions">
                    {isBase &&
                      (align.pageId === sheet.page.id ? (
                        <span className="gw-hint">Alineando…</span>
                      ) : (
                        <button type="button" className="gw-btn gw-btn--sm" onClick={() => align.start(sheet.page.id)}>
                          {placement ? 'Alinear de nuevo' : 'Alinear con 2 puntos'}
                        </button>
                      ))}
                    {isBase && placement && removing !== sheet.page.id && (
                      <button type="button" className="gw-btn gw-btn--sm" onClick={() => setRemoving(sheet.page.id)}>
                        Quitar alineación
                      </button>
                    )}
                    {routed && (
                      <Link to={paths.page(page.project_id, sheet.page.id)} className="gw-btn gw-btn--sm" title={`Medir en ${sheet.page.name}: lo que midas queda en la hoja de ${DISCIPLINE_LABEL[sheet.discipline]}`}>
                      Medir en esta hoja
                    </Link>
                    )}
                    <span className="gw-hint">{isBase ? (placement ? 'Alineada con 2 puntos.' : 'Sin alinear: se ajusta al tamaño de la hoja.') : null}</span>
                  </div>
                )}
                {removing === sheet.page.id && (
                  <div className="gw-capas__confirm" role="alertdialog" aria-label="Quitar la alineación">
                    <span>¿Quitar la alineación de {sheet.page.name}?</span>
                    <button
                      type="button"
                      className="gw-btn gw-btn--sm"
                      onClick={() => {
                        capas.patchSheet(sheet.page.id, { refs: [] });
                        setRemoving(null);
                      }}
                    >
                      Quitar
                    </button>
                    <button type="button" className="gw-btn gw-btn--sm" onClick={() => setRemoving(null)}>
                      Conservar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {isBase && others.length > 0 && (
        <section aria-label="Otras hojas">
          <h3 className="gw-group-title">Otras hojas del proyecto</h3>
          <ul className="gw-capas__list">
            {others.map((sheet) => (
              <li key={sheet.page.id} className="gw-capas__row">
                <span className="gw-capas__name">
                  <strong>{DISCIPLINE_LABEL[sheet.discipline]}</strong>
                  <span className="gw-muted"> · {sheet.page.name}</span>
                </span>
                <button type="button" className="gw-btn gw-btn--sm" onClick={() => capas.patchSheet(sheet.page.id, { baseId: page.id })}>
                  Superponer aquí
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isBase && cruces.data && cruces.data.pares.length > 0 && (
        <section aria-label="Cruce de especialidades">
          <h3 className="gw-group-title">Cruce con pavimentación</h3>
          {cruces.data.pares.map((par) => (
            <div key={par.pavimentacionId}>
              {!par.alineada && <p className="gw-hint">Las hojas no están alineadas por 2 puntos: el cruce supone que quedan en la misma posición.</p>}
              <ul className="gw-capas__list" aria-label="Reglas del cruce">
                {par.reglas.map((regla) => (
                  <li key={regla.id} className="gw-capas__rule" data-state={regla.estado}>
                    <strong>{regla.titulo}</strong>: {STATE_TEXT[regla.estado]}. <span className="gw-muted">{regla.estado === 'no_verificable' ? regla.nota.replace(`${NO_VERIFICABLE}: `, '') : regla.nota}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {hallazgos.length > 0 && (
            <ol className="gw-capas__list gw-capas__findings" aria-label="Descuadres">
              {hallazgos.map((hallazgo, index) => (
                <li key={hallazgo.id}>
                  <button type="button" className="gw-capas__finding" onClick={() => (hallazgo.ubicacion.hojaId === page.id ? zoom?.centerOn(hallazgo.ubicacion) : undefined)}>
                    <span className="gw-capas__num" data-gravedad={hallazgo.gravedad} aria-hidden="true">
                      {index + 1}
                    </span>
                    <span>
                      <strong>{hallazgo.titulo}</strong> <span className="gw-muted">(gravedad {hallazgo.gravedad})</span>
                      <br />
                      <span className="gw-muted">{hallazgo.detalle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

import { Box, Focus } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api';
import { useApi } from '../api/context';
import { useProject } from '../api/queries';
import type { Condition, Measurement, Page } from '../api/types';
import { paths } from '../app/paths';
import { UOM_LABEL } from '../domain/quantityMatrix';
import { plural } from '../lib/format';
import { NOT_MEASURED, formatQuantityValue } from '../lib/quantities';
import { DEFAULT_THICKNESS_M, SHEET_REASONS, type Pending, type PendingReason, type Solid, type SolidFlag } from './geometry';
import { useVista3D } from './useVista3D';
import { Vista3DScene } from './Vista3DScene';
import './vista3d.css';

const REASON_TEXT: Record<PendingReason, string> = {
  missing_scale: 'La hoja no tiene escala.',
  invalid_scale: 'La escala de la hoja no es válida.',
  invalid_dpi: 'La resolución de la hoja no es válida.',
  missing_size: 'No se conoce el tamaño de la hoja.',
  missing_height: 'Falta el alto de la partida: se dibuja plana.',
  missing_thickness: 'Falta el espesor de la partida: se dibuja plana.',
  invalid_geometry: 'Hay formas medidas que no se pueden levantar.',
};

const FLAG_TEXT: Record<SolidFlag, string> = {
  default_thickness: `Espesor supuesto de ${Math.round(DEFAULT_THICKNESS_M * 100)} cm.`,
  marker: 'Marcador sin medidas.',
  flat: 'Dibujada plana.',
  slope_ignored: 'Su pendiente no se dibuja.',
};

const PIECE_WORD = {
  wall: ['tramo', 'tramos'],
  slab: ['losa', 'losas'],
  box: ['pieza', 'piezas'],
} as const;

/** What a partida lifted on this sheet: how many pieces and which flags they carry. */
function describeSolids(solids: Solid[]): string {
  const [singular, pluralForm] = PIECE_WORD[solids[0].kind];
  const flags = new Set(solids.flatMap((solid) => solid.flags));
  return [plural(solids.length, singular, pluralForm) + '.', ...[...flags].map((flag) => FLAG_TEXT[flag])].join(' ');
}

/** The first quantity of the partida, as the backend measured it on this sheet. */
function totalOf(condition: Condition, measurements: Measurement[]): { value: string; unit: string | null } | null {
  const spec = condition.quantities[0];
  if (!spec) return null;
  const found = measurements.find((m) => m.condition_id === condition.id && m.qkey === `${spec.type}.${spec.uom}`);
  if (!found || found.value === null) return { value: NOT_MEASURED, unit: null };
  return { value: formatQuantityValue(found.value, spec.uom), unit: UOM_LABEL[spec.uom] ?? spec.uom };
}

/**
 * 3D view of one sheet: what was measured, standing at the height or thickness of its partida. It is not a model
 * generated from the plan. A partida without a dimension is never invented: it is drawn flat or left out, and listed.
 */
export function Vista3DScreen() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  const api = useApi();
  const view = useVista3D(projectId);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [showFloor, setShowFloor] = useState(true);
  const [recenter, setRecenter] = useState(0);
  const { page, lift } = view;

  const conditionById = new Map(view.conditions.map((condition) => [condition.id, condition]));
  const colors = Object.fromEntries(view.conditions.map((condition) => [condition.id, condition.color]));
  const solidsByCondition = new Map<string, Solid[]>();
  for (const solid of lift?.solids ?? []) {
    solidsByCondition.set(solid.conditionId, [...(solidsByCondition.get(solid.conditionId) ?? []), solid]);
  }
  const rows = view.conditions.filter((condition) => solidsByCondition.has(condition.id));
  const visibleSolids = (lift?.solids ?? []).filter((solid) => !hidden.has(solid.conditionId));

  function toggle(conditionId: string) {
    setHidden((current) => {
      const next = new Set(current);
      if (!next.delete(conditionId)) next.add(conditionId);
      return next;
    });
  }

  if (project.isError) {
    return (
      <div className="gw-page">
        <div className="gw-alert" role="alert">
          <span>{errorMessage(project.error)}</span>
          <Link to={paths.projects()} className="gw-btn">
            Volver a proyectos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="gw-vista3d">
      {view.error !== null && (
        <div className="gw-alert" role="alert">
          <span>{errorMessage(view.error)}</span>
          <button type="button" className="gw-btn" onClick={view.refetch}>
            Reintentar
          </button>
        </div>
      )}

      {view.isLoading && (
        <div className="gw-card gw-card--pad" aria-busy="true" aria-label="Cargando la vista 3D">
          <span className="gw-skeleton gw-skeleton--text" style={{ width: '60%' }} />
        </div>
      )}

      {!view.isLoading && view.error === null && view.pages.length === 0 && (
        <div className="gw-card gw-empty">
          <Box aria-hidden="true" />
          <div>
            <h2>Todavía no hay hojas para ver en 3D</h2>
            <p className="gw-muted">Sube un plano y mide en él: aquí aparece lo medido en volumen.</p>
          </div>
          <Link to={paths.project(projectId)} className="gw-btn">
            Ver las hojas
          </Link>
        </div>
      )}

      {page && (
        <>
          {lift && lift.solids.length === 0 && !view.isLoading && (
            <>
              <div className="gw-vista3d__bar">
                <SheetSelect pages={view.pages} pageId={page.id} onSelect={view.selectPage} />
              </div>
              <NothingToLift page={page} projectId={projectId} pending={lift.pending} shapeCount={view.shapeCount} />
            </>
          )}

          {lift && lift.solids.length > 0 && (
            <div className="gw-vista3d__layout">
              <div className="gw-card gw-vista3d__stage">
                <div className="gw-vista3d__canvas" role="img" aria-label={`Vista 3D de la hoja ${page.name}`}>
                  <Vista3DScene
                    solids={visibleSolids}
                    colors={colors}
                    sheet={lift.sheet}
                    bounds={lift.bounds}
                    showFloor={showFloor}
                    floorImage={api.pageImageUrl(page)}
                    recenter={recenter}
                  />
                </div>
                <div className="gw-vista3d__float">
                  <SheetSelect pages={view.pages} pageId={page.id} onSelect={view.selectPage} />
                  <span className="gw-vista3d__sep" aria-hidden="true" />
                  <label className="gw-vista3d__check">
                    <input type="checkbox" checked={showFloor} onChange={(event) => setShowFloor(event.target.checked)} />
                    Plano de piso
                  </label>
                  <span className="gw-vista3d__sep" aria-hidden="true" />
                  <button type="button" className="gw-btn gw-btn--sm" onClick={() => setRecenter((count) => count + 1)} title="Volver al encuadre inicial">
                    <Focus aria-hidden="true" />
                    Centrar
                  </button>
                </div>
                <p className="gw-hint gw-vista3d__help">
                  Muestra lo que mediste en el plano, a su escala. No es un modelo generado a partir del plano. Arrastra para girar, rueda para acercar, botón derecho para desplazar.
                </p>
              </div>

              <aside className="gw-card gw-vista3d__side" aria-label="Partidas de la hoja">
                <div className="gw-card__head">
                  <h2>Partidas</h2>
                </div>
                <ul className="gw-list gw-list--dense">
                  {rows.map((condition) => {
                    const total = totalOf(condition, view.measurements);
                    const solids = solidsByCondition.get(condition.id) ?? [];
                    return (
                      <li key={condition.id}>
                        <label className="gw-list__row gw-vista3d__row">
                          <input
                            type="checkbox"
                            checked={!hidden.has(condition.id)}
                            onChange={() => toggle(condition.id)}
                            aria-label={`Mostrar ${condition.name}`}
                          />
                          <span className="gw-swatch" style={{ '--swatch': condition.color } as CSSProperties} />
                          <span className="gw-list__title">{condition.name}</span>
                          {total && (
                            <span className="gw-chip">
                              <span className="gw-chip__value">{total.value}</span>
                              {total.unit && <span className="gw-chip__unit">{total.unit}</span>}
                            </span>
                          )}
                        </label>
                        <p className="gw-hint gw-vista3d__detail">{describeSolids(solids)}</p>
                      </li>
                    );
                  })}
                </ul>

                {lift.pending.length > 0 && (
                  <PendingList pending={lift.pending} conditionById={conditionById} projectId={projectId} pageId={page.id} />
                )}
              </aside>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SheetSelect({ pages, pageId, onSelect }: { pages: Page[]; pageId: string; onSelect: (pageId: string) => void }) {
  return (
    <select className="gw-select gw-vista3d__select" aria-label="Hoja" title="Hoja" value={pageId} onChange={(event) => onSelect(event.target.value)}>
      {pages.map((sheet) => (
        <option key={sheet.id} value={sheet.id}>
          {sheet.name}
        </option>
      ))}
    </select>
  );
}

function PendingList({
  pending,
  conditionById,
  projectId,
  pageId,
}: {
  pending: Pending[];
  conditionById: Map<string, Condition>;
  projectId: string;
  pageId: string;
}) {
  return (
    <div className="gw-vista3d__pending">
      <div className="gw-group-title">No se pudo levantar</div>
      <ul className="gw-list gw-list--dense">
        {pending.map((item) => (
          <li key={`${item.conditionId}|${item.reason}`}>
            <div className="gw-list__row gw-vista3d__row">
              <span className="gw-swatch" style={{ '--swatch': conditionById.get(item.conditionId)?.color } as CSSProperties} />
              <span className="gw-list__title">{item.name}</span>
            </div>
            <p className="gw-hint gw-vista3d__detail">{REASON_TEXT[item.reason]}</p>
          </li>
        ))}
      </ul>
      <Link to={paths.page(projectId, pageId)} className="gw-btn gw-btn--sm">
        Abrir la hoja
      </Link>
    </div>
  );
}

/** Nothing of this sheet can be shown: say what is missing and where to fix it. */
function NothingToLift({ page, projectId, pending, shapeCount }: { page: Page; projectId: string; pending: Pending[]; shapeCount: number }) {
  const sheetReason = pending.find((item) => SHEET_REASONS.includes(item.reason))?.reason;
  const reasons = [...new Set(pending.map((item) => item.reason))];
  const names = [...new Set(pending.map((item) => item.name))];
  return (
    <div className="gw-card gw-empty" role="status">
      <Box aria-hidden="true" />
      <div>
        <h2>Esta hoja no tiene nada que mostrar en 3D</h2>
        {shapeCount === 0 ? (
          <p className="gw-muted">Todavía no mediste nada en {page.name}. Mide en el plano y vuelve aquí.</p>
        ) : (
          <p className="gw-muted">
            {sheetReason ? REASON_TEXT[sheetReason] : reasons.map((reason) => REASON_TEXT[reason]).join(' ')}{' '}
            {sheetReason ? `Sin ella no se pueden poner a medida ${names.join(', ')}.` : `Partidas: ${names.join(', ')}.`}
          </p>
        )}
      </div>
      <Link to={paths.page(projectId, page.id)} className="gw-btn">
        {sheetReason === 'missing_scale' || sheetReason === 'invalid_scale' ? 'Abrir la hoja y fijar la escala' : 'Abrir la hoja'}
      </Link>
    </div>
  );
}

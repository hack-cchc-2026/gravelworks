import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useApi } from '../../api/context';
import { queryKeys } from '../../api/queries';
import type { Condition, Page, Point, Shape } from '../../api/types';
import { inheritedTarget } from './refs';
import type { Level, RefPoint, Zone } from './types';

type Tool = 'zone' | 'p1' | 'p2';

/** A click this close (in screen px) to a measured vertex lands on it: axis crossings are where walls meet. */
const SNAP_PX = 12;
/** A zone smaller than this share of the sheet is a stray click, not a zone. */
const MIN_ZONE = 0.01;
/** Largest height of the sheet in the dialog, as a share of the window. */
const SHEET_MAX_VH = 66;

const formatM = (value: number) => value.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parseM = (text: string): number | null => {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
};
const textOf = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(Math.round(value * 1000) / 1000).replace('.', ','));

const FULL: Zone = { x0: 0, y0: 0, x1: 1, y1: 1 };
/** The zone with a margin of 3 % of the sheet, inside the sheet. */
const padded = (zone: Zone): Zone => ({
  x0: Math.max(0, zone.x0 - 0.03),
  y0: Math.max(0, zone.y0 - 0.03),
  x1: Math.min(1, zone.x1 + 0.03),
  y1: Math.min(1, zone.y1 + 0.03),
});

type Props = {
  level: Level;
  /** Position of the level in the list: the first one defines the system. */
  index: number;
  levels: Level[];
  pages: Page[];
  conditions: Condition[];
  onSave: (level: Level) => void;
  onClose: () => void;
};

/**
 * Editing of one level: its name, sheet and elevation, the zone dragged over the sheet and the two reference points
 * clicked on it, with their coordinates in the building. Nothing is saved until «Guardar».
 */
export function LevelEditor({ level, index, levels, pages, conditions, onSave, onClose }: Props) {
  const api = useApi();
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [name, setName] = useState(level.name);
  const [pageId, setPageId] = useState(level.pageId);
  const [zone, setZone] = useState<Zone | null>(level.zone);
  const [refs, setRefs] = useState<RefPoint[]>(level.refs);
  const [elevation, setElevation] = useState(textOf(level.elevation));
  // One partida, or every one (null); a list of several saved before is kept while it is not changed here.
  const [partidas, setPartidas] = useState<string[] | null>(level.conditionIds);
  const [coords, setCoords] = useState<string[][]>(level.refs.map((item) => [textOf(item.building?.x), textOf(item.building?.y)]));
  const [tool, setTool] = useState<Tool>('zone');
  const [drag, setDrag] = useState<{ start: Point; end: Point } | null>(null);
  const [tried, setTried] = useState(false);

  const page = pages.find((item) => item.id === pageId);
  const takeoff = useQuery({ queryKey: queryKeys.takeoff(pageId), queryFn: () => api.getTakeoff(pageId), enabled: pageId !== '' });
  const shapes: Shape[] = useMemo(() => takeoff.data?.shapes ?? [], [takeoff.data]);
  const colors = useMemo(() => new Map(conditions.map((condition) => [condition.id, condition.color])), [conditions]);
  const vertices = useMemo(() => shapes.flatMap((shape) => shape.points), [shapes]);

  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector<HTMLElement>('input')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  const w = page?.width_px ?? 1414;
  const h = page?.height_px ?? 1000;
  // While the points are marked, a level with a zone shows only its zone (a little wider), larger, to click closer.
  const view: Zone = tool !== 'zone' && zone ? padded(zone) : FULL;
  const vw = (view.x1 - view.x0) * w;
  const vh = (view.y1 - view.y0) * h;
  const mark = Math.max(vw, vh);
  // The zoom moves and scales the whole sheet with CSS: redrawing a 6600 px image in an SVG froze the page.
  const spanX = view.x1 - view.x0;
  const spanY = view.y1 - view.y0;
  const planeStyle = { left: `${(-view.x0 / spanX) * 100}%`, top: `${(-view.y0 / spanY) * 100}%`, width: `${100 / spanX}%`, height: `${100 / spanY}%` };

  /** The pointer on the sheet, normalized; snapped to a measured vertex when one is close, for the points. */
  function pointOf(event: ReactPointerEvent, snap: boolean): Point | null {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    // The overlay covers the whole sheet, also the part cut off by the zoom: its box is the sheet.
    const p = { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
    if (!snap) return p;
    let best: Point | null = null;
    let bestDistance = SNAP_PX;
    for (const v of vertices) {
      const distance = Math.hypot((v.x - p.x) * box.width, (v.y - p.y) * box.height);
      if (distance <= bestDistance) {
        best = v;
        bestDistance = distance;
      }
    }
    return best ? { x: best.x, y: best.y } : p;
  }

  function onPointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    if (tool === 'zone') {
      const p = pointOf(event, false);
      if (!p) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      setDrag({ start: p, end: p });
      return;
    }
    const p = pointOf(event, true);
    if (!p) return;
    const at = tool === 'p1' ? 0 : 1;
    setRefs((current) => {
      const next = [...current];
      next[at] = { image: p, building: current[at]?.building ?? null };
      return next.slice(0, Math.max(at + 1, current.length));
    });
    setCoords((current) => {
      const next = [...current];
      next[at] = current[at] ?? ['', ''];
      return next;
    });
    if (tool === 'p1') setTool('p2');
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drag) return;
    const p = pointOf(event, false);
    if (p) setDrag({ start: drag.start, end: p });
  }

  function onPointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drag) return;
    // The end is where the pointer is let go: a fast drag may end before the last move was drawn.
    const end = pointOf(event, false) ?? drag.end;
    const next = { x0: Math.min(drag.start.x, end.x), y0: Math.min(drag.start.y, end.y), x1: Math.max(drag.start.x, end.x), y1: Math.max(drag.start.y, end.y) };
    if (next.x1 - next.x0 >= MIN_ZONE && next.y1 - next.y0 >= MIN_ZONE) setZone(next);
    setDrag(null);
  }

  function removeRef(at: number) {
    // Without point 1, point 2 would be read as point 1: both go.
    setRefs((current) => (at === 0 ? [] : current.slice(0, 1)));
    setCoords((current) => (at === 0 ? [] : current.slice(0, 1)));
    setTool(at === 0 ? 'p1' : 'p2');
  }

  function changePage(next: string) {
    setPageId(next);
    // The zone and the points belonged to the other sheet.
    setZone(null);
    setRefs([]);
    setCoords([]);
  }

  const elevationValue = parseM(elevation);
  const elevationInvalid = elevationValue === null || Number.isNaN(elevationValue);
  const parsedCoords = refs.map((_, at) => {
    const [xText = '', yText = ''] = coords[at] ?? [];
    const x = parseM(xText);
    const y = parseM(yText);
    if (x === null && y === null) return { building: null, invalid: false };
    if (x === null || y === null || Number.isNaN(x) || Number.isNaN(y)) return { building: null, invalid: true };
    return { building: { x, y }, invalid: false };
  });
  const invalid = elevationInvalid || parsedCoords.some((item) => item.invalid) || name.trim() === '';

  function save() {
    setTried(true);
    if (invalid || elevationValue === null) return;
    onSave({
      ...level,
      name: name.trim(),
      pageId,
      zone,
      refs: refs.map((item, at) => ({ image: item.image, building: parsedCoords[at].building })),
      elevation: elevationValue,
      conditionIds: partidas,
    });
  }

  const shown = drag ? { x0: Math.min(drag.start.x, drag.end.x), y0: Math.min(drag.start.y, drag.end.y), x1: Math.max(drag.start.x, drag.end.x), y1: Math.max(drag.start.y, drag.end.y) } : zone;
  const sheetWidth = `min(100%, calc(${SHEET_MAX_VH}dvh * ${vw} / ${vh}))`;
  const pointHelp =
    index === 0
      ? 'Vacías: su lugar en esta hoja. El primer nivel define el sistema del edificio.'
      : `Vacías: las del mismo punto en ${levels[0]?.name || 'el primer nivel'}.`;

  return createPortal(
    <div className="gw-dialog-backdrop">
      <div ref={ref} className="gw-dialog gw-niveles__dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <div className="gw-dialog__head gw-niveles__dialog-head">
          <h2 id={titleId}>Editar {level.name || 'nivel'}</h2>
          <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label="Cerrar" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="gw-dialog__body gw-niveles__editor">
          <div className="gw-niveles__sheet-col">
            <div className="gw-segmented" role="group" aria-label="Qué marcar en la hoja">
              <button type="button" aria-pressed={tool === 'zone'} onClick={() => setTool('zone')}>
                Zona
              </button>
              <button type="button" aria-pressed={tool === 'p1'} onClick={() => setTool('p1')}>
                Punto 1
              </button>
              <button type="button" aria-pressed={tool === 'p2'} disabled={refs.length === 0} title={refs.length === 0 ? 'Marca primero el punto 1' : undefined} onClick={() => setTool('p2')}>
                Punto 2
              </button>
            </div>
            <p className="gw-hint gw-niveles__tool-help">
              {tool === 'zone'
                ? 'Arrastra sobre la hoja para marcar la planta de este nivel.'
                : `Haz clic en el cruce de dos ejes que esté en todas las plantas. Se pega a la esquina medida más cercana.${zone ? ' Se ve solo la zona.' : ''}`}
            </p>
            <div className="gw-niveles__sheet" style={{ width: sheetWidth, aspectRatio: `${vw} / ${vh}` }} role="img" aria-label={page ? `Hoja ${page.name}` : 'Hoja'}>
              <div className="gw-niveles__plane" style={planeStyle}>
              {page && <img src={api.pageImageUrl(page)} alt="" draggable={false} />}
              <svg
                ref={svgRef}
                viewBox={`0 0 ${w} ${h}`}
                preserveAspectRatio="none"
                className={tool === 'zone' ? 'gw-niveles__overlay is-zone' : 'gw-niveles__overlay'}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={() => setDrag(null)}
                aria-hidden="true"
              >
                {shapes.map((shape) => (
                  <polyline
                    key={shape.id}
                    points={[...shape.points, ...(shape.type === 'polygon' ? [shape.points[0]] : [])].map((p) => `${p.x * w},${p.y * h}`).join(' ')}
                    fill="none"
                    stroke={colors.get(shape.condition_id) ?? 'currentColor'}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                    opacity={0.75}
                  />
                ))}
                {shown && tool === 'zone' && (
                  <rect
                    className="gw-niveles__zone"
                    x={shown.x0 * w}
                    y={shown.y0 * h}
                    width={(shown.x1 - shown.x0) * w}
                    height={(shown.y1 - shown.y0) * h}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {refs.map((item, at) => (
                  <g key={at} className="gw-niveles__ref" transform={`translate(${item.image.x * w} ${item.image.y * h})`}>
                    <circle r={mark / 160} vectorEffect="non-scaling-stroke" />
                    <text x={mark / 110} y={-mark / 160} fontSize={mark / 70}>
                      {at + 1}
                    </text>
                  </g>
                ))}
              </svg>
              </div>
            </div>
          </div>

          <div className="gw-niveles__fields">
            <label className="gw-field">
              <span className="gw-label">Nombre</span>
              <input className="gw-input" value={name} aria-invalid={tried && name.trim() === ''} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className="gw-field">
              <span className="gw-label">Hoja</span>
              <select className="gw-select" value={pageId} onChange={(event) => changePage(event.target.value)}>
                {pages.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="gw-field">
              <span className="gw-label">Cota del piso (m)</span>
              <input className="gw-input" inputMode="decimal" value={elevation} aria-invalid={tried && elevationInvalid} onChange={(event) => setElevation(event.target.value)} />
            </label>

            <label className="gw-field">
              <span className="gw-label">Partidas</span>
              <select className="gw-select" value={partidas?.length === 1 ? partidas[0] : ''} onChange={(event) => setPartidas(event.target.value ? [event.target.value] : null)}>
                <option value="">Todas las de la zona</option>
                {conditions.map((condition) => (
                  <option key={condition.id} value={condition.id}>
                    Solo {condition.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="gw-field">
              <span className="gw-label">Zona</span>
              <div className="gw-niveles__inline">
                <span className="gw-hint">{zone ? 'Parte de la hoja' : 'Toda la hoja'}</span>
                {zone && (
                  <button type="button" className="gw-btn gw-btn--sm gw-btn--text" onClick={() => setZone(null)}>
                    Usar toda la hoja
                  </button>
                )}
              </div>
            </div>

            <div className="gw-field">
              <span className="gw-label">Puntos de referencia, en el edificio (m)</span>
              {[0, 1].map((at) => {
                const item = refs[at];
                if (!item) return <p key={at} className="gw-hint">Punto {at + 1}: sin marcar.</p>;
                const inherited = inheritedTarget(at, index, levels, pages, page, item);
                const [xText = '', yText = ''] = coords[at] ?? [];
                const setCoord = (axis: 0 | 1, text: string) =>
                  setCoords((current) => {
                    const next = current.map((pair) => [...pair]);
                    next[at] = [...(next[at] ?? ['', ''])];
                    next[at][axis] = text;
                    return next;
                  });
                return (
                  <div key={at} className="gw-niveles__ref-row">
                    <span className="gw-niveles__ref-name">{at + 1}</span>
                    <input
                      className="gw-input"
                      inputMode="decimal"
                      aria-label={`X del punto ${at + 1}, en metros`}
                      placeholder={inherited ? `X ${formatM(inherited.x)}` : 'X'}
                      value={xText}
                      aria-invalid={tried && parsedCoords[at]?.invalid}
                      onChange={(event) => setCoord(0, event.target.value)}
                    />
                    <input
                      className="gw-input"
                      inputMode="decimal"
                      aria-label={`Y del punto ${at + 1}, en metros`}
                      placeholder={inherited ? `Y ${formatM(inherited.y)}` : 'Y'}
                      value={yText}
                      aria-invalid={tried && parsedCoords[at]?.invalid}
                      onChange={(event) => setCoord(1, event.target.value)}
                    />
                    <button type="button" className="gw-icon-btn gw-icon-btn--sm" aria-label={`Quitar el punto ${at + 1}`} title="Quitar el punto" onClick={() => removeRef(at)}>
                      <X aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
              <p className="gw-hint">{pointHelp} Y crece hacia abajo de la hoja.</p>
              {tried && parsedCoords.some((item) => item.invalid) && (
                <p className="gw-hint" role="alert">
                  Escribe X e Y del punto, o deja las dos vacías.
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="gw-dialog__foot">
          <button type="button" className="gw-btn gw-btn--text" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="gw-btn gw-btn--primary" onClick={save}>
            Guardar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

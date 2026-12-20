import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Bounds, DxfDrawing, DxfShape, Point } from './parseDxf';
import './dxf.css';

/** Ventana visible en coordenadas del dibujo (y hacia arriba, como en CAD). */
type View = { x: number; y: number; w: number; h: number };

const ZOOM_STEP = 1.2;
const PAD = 0.05;

/** La ventana con la misma proporción que el visor, centrada en el dibujo. */
function fitView(bounds: Bounds, aspect: number): View {
  const bw = Math.max(bounds.maxX - bounds.minX, 1e-9);
  const bh = Math.max(bounds.maxY - bounds.minY, 1e-9);
  const w0 = Math.max(bw, bh * aspect) * (1 + 2 * PAD);
  const h0 = w0 / aspect;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const cy = (bounds.minY + bounds.maxY) / 2;
  return { x: cx - w0 / 2, y: cy - h0 / 2, w: w0, h: h0 };
}

/** Trazos de todas las formas, con y invertida: el SVG tiene el eje Y hacia abajo. */
function buildPath(shapes: DxfShape[]): string {
  const parts: string[] = [];
  const line = (points: Point[], closed: boolean) => {
    if (points.length < 2) return;
    parts.push(`M${points[0].x} ${-points[0].y}`);
    for (let i = 1; i < points.length; i++) parts.push(`L${points[i].x} ${-points[i].y}`);
    if (closed) parts.push('Z');
  };
  for (const s of shapes) {
    if (s.kind === 'polyline') line(s.points, s.closed);
    else if (s.kind === 'arc') line(s.points, false);
    else if (s.kind === 'circle') {
      const { x, y } = s.center;
      const r = s.radius;
      parts.push(`M${x - r} ${-y}A${r} ${r} 0 1 0 ${x + r} ${-y}A${r} ${r} 0 1 0 ${x - r} ${-y}`);
    }
  }
  return parts.join('');
}

export function DxfViewer({ drawing }: { drawing: DxfDrawing }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: 1, h: 1 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const path = useMemo(() => buildPath(drawing.shapes), [drawing.shapes]);
  const texts = useMemo(() => drawing.shapes.filter((s): s is Extract<DxfShape, { kind: 'text' }> => s.kind === 'text'), [drawing.shapes]);

  const fit = () => {
    const rect = svgRef.current?.getBoundingClientRect();
    const aspect = rect && rect.height > 0 ? rect.width / rect.height : 1;
    setView(fitView(drawing.bounds, aspect));
  };

  // Ajusta al dibujo antes de pintar, y de nuevo si cambia el dibujo.
  useLayoutEffect(fit, [drawing]);

  // Zoom con la rueda hacia el puntero. Con listener propio para poder usar preventDefault.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const fx = (event.clientX - rect.left) / rect.width;
      const fy = (event.clientY - rect.top) / rect.height;
      const factor = event.deltaY > 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      setView((v) => {
        const wx = v.x + fx * v.w;
        const wy = v.y + v.h - fy * v.h;
        return { x: wx - (wx - v.x) * factor, y: wy - (wy - v.y) * factor, w: v.w * factor, h: v.h * factor };
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (factor: number) =>
    setView((v) => {
      const cx = v.x + v.w / 2;
      const cy = v.y + v.h / 2;
      return { x: cx - (v.w * factor) / 2, y: cy - (v.h * factor) / 2, w: v.w * factor, h: v.h * factor };
    });

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    drag.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const last = drag.current;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!last || !rect) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    drag.current = { x: event.clientX, y: event.clientY };
    setView((v) => ({ ...v, x: v.x - (dx / rect.width) * v.w, y: v.y + (dy / rect.height) * v.h }));
  };

  const onPointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div className="gw-dxf">
      <div className="gw-dxf__tools" role="toolbar" aria-label="Zoom del dibujo">
        <button type="button" className="gw-btn" onClick={() => zoomBy(1 / ZOOM_STEP)} aria-label="Acercar">
          <ZoomIn aria-hidden="true" />
        </button>
        <button type="button" className="gw-btn" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Alejar">
          <ZoomOut aria-hidden="true" />
        </button>
        <button type="button" className="gw-btn" onClick={fit} aria-label="Ajustar al dibujo">
          <Maximize2 aria-hidden="true" />
        </button>
        {drawing.skipped > 0 && (
          <span className="gw-muted">{drawing.skipped} entidades no se dibujan (sombreados, cotas, sólidos).</span>
        )}
      </div>
      <svg
        ref={svgRef}
        className="gw-dxf__canvas"
        role="img"
        aria-label="Dibujo DXF"
        viewBox={`${view.x} ${-(view.y + view.h)} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <path d={path} className="gw-dxf__lines" vectorEffect="non-scaling-stroke" />
        {texts.map((t, i) => (
          <text
            key={i}
            x={t.at.x}
            y={-t.at.y}
            fontSize={t.height || 1}
            textAnchor={t.anchor}
            transform={t.rotation ? `rotate(${-t.rotation} ${t.at.x} ${-t.at.y})` : undefined}
            className="gw-dxf__text"
          >
            {t.text}
          </text>
        ))}
      </svg>
    </div>
  );
}

import DxfParser, { type IDxf, type IEntity, type IPoint } from 'dxf-parser';

/**
 * Lectura de un DXF en el navegador, solo para mirarlo. No calcula cantidades: las cantidades
 * de un plano las calcula el backend. Aquí se convierte la geometría a formas 2D simples.
 */

export type Point = { x: number; y: number };

export type DxfShape =
  | { kind: 'polyline'; points: Point[]; closed: boolean; layer: string }
  | { kind: 'circle'; center: Point; radius: number; layer: string }
  | { kind: 'arc'; points: Point[]; layer: string }
  | { kind: 'text'; at: Point; height: number; text: string; layer: string; anchor: TextAnchor; rotation: number };

export type TextAnchor = 'start' | 'middle' | 'end';

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export type DxfDrawing = {
  shapes: DxfShape[];
  bounds: Bounds;
  /** Entidades que no se dibujan (3DFACE, DIMENSION, HATCH, etc.): se cuentan para avisar. */
  skipped: number;
};

/** Un bulge de polilínea es tan(θ/4): se muestrea el arco cada ~5°. */
const STEP_RAD = Math.PI / 36;

export class DxfReadError extends Error {}

export function parseDxf(text: string): DxfDrawing {
  let dxf: IDxf | null;
  try {
    dxf = new DxfParser().parseSync(text);
  } catch (error) {
    throw new DxfReadError(error instanceof Error ? error.message : 'No se pudo leer el DXF.');
  }
  if (!dxf) throw new DxfReadError('El archivo no parece un DXF.');

  const shapes: DxfShape[] = [];
  let skipped = 0;
  for (const entity of dxf.entities) {
    const converted = entity.type === 'INSERT' ? expandInsert(entity, dxf) : convert(entity, IDENTITY);
    if (converted === null) skipped += 1;
    else shapes.push(...converted);
  }
  const bounds = boundsOf(shapes);
  if (!Number.isFinite(bounds.minX)) throw new DxfReadError('El DXF no tiene geometría que se pueda dibujar.');
  return { shapes, bounds, skipped };
}

type Transform = (p: Point) => Point;
const IDENTITY: Transform = (p) => ({ x: p.x, y: p.y });

/** Devuelve las formas de una entidad, o null si no se sabe dibujarla. */
function convert(entity: IEntity, transform: Transform): DxfShape[] | null {
  const layer = entity.layer ?? '0';
  switch (entity.type) {
    case 'LINE': {
      const e = entity as IEntity & { vertices: IPoint[] };
      return [{ kind: 'polyline', points: e.vertices.map(transform), closed: false, layer }];
    }
    case 'LWPOLYLINE': {
      const e = entity as IEntity & { vertices: (IPoint & { bulge?: number })[]; shape?: boolean };
      return [{ kind: 'polyline', points: bulgedPoints(e.vertices, !!e.shape, transform), closed: !!e.shape, layer }];
    }
    case 'POLYLINE': {
      const e = entity as IEntity & { vertices: (IPoint & { bulge?: number })[]; shape?: boolean };
      return [{ kind: 'polyline', points: bulgedPoints(e.vertices, !!e.shape, transform), closed: !!e.shape, layer }];
    }
    case 'CIRCLE': {
      const e = entity as IEntity & { center: IPoint; radius: number };
      const c = transform(e.center);
      const r = e.radius * scaleOf(transform);
      return [{ kind: 'circle', center: c, radius: r, layer }];
    }
    case 'ARC': {
      const e = entity as IEntity & { center: IPoint; radius: number; startAngle: number; endAngle: number };
      return [{ kind: 'arc', points: arcPoints(e.center, e.radius, e.startAngle, e.endAngle, transform), layer }];
    }
    case 'TEXT': {
      // Con alineación (halign ≠ izquierda) el punto que cuenta es el de alineación (endPoint), no el inicio.
      const e = entity as IEntity & { startPoint: IPoint; endPoint?: IPoint; textHeight: number; text: string; halign?: number; rotation?: number };
      const halign = e.halign ?? 0;
      const aligned = halign !== 0 && halign !== 3 && e.endPoint ? e.endPoint : e.startPoint;
      return [{
        kind: 'text', at: transform(aligned), height: e.textHeight * scaleOf(transform), text: e.text, layer,
        anchor: halign === 1 || halign === 4 ? 'middle' : halign === 2 ? 'end' : 'start',
        rotation: e.rotation ?? 0,
      }];
    }
    case 'MTEXT': {
      // attachmentPoint 1-3: arriba izq/centro/der; 4-6 medio; 7-9 abajo. Columna 0,1,2 → inicio, centro, fin.
      const e = entity as IEntity & { position: IPoint; height: number; text: string; attachmentPoint?: number; rotation?: number };
      const column = ((e.attachmentPoint ?? 1) - 1) % 3;
      return [{
        kind: 'text', at: transform(e.position), height: e.height * scaleOf(transform), text: e.text, layer,
        anchor: column === 1 ? 'middle' : column === 2 ? 'end' : 'start',
        rotation: e.rotation ?? 0,
      }];
    }
    default:
      return null;
  }
}

/**
 * Un INSERT dibuja su bloque: se aplica escala, rotación y posición del insert a cada entidad del bloque.
 * Solo un nivel de anidación; un bloque que vuelve a insertar otro no se sigue.
 */
export function expandInsert(entity: IEntity, dxf: IDxf): DxfShape[] | null {
  const e = entity as IEntity & { name: string; position: IPoint; xScale: number; yScale: number; rotation: number };
  const block = dxf.blocks[e.name];
  if (!block) return null;
  // Los grupos 41/42/50 faltan cuando valen lo normal: 1, 1 y 0.
  const angle = ((e.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const transform: Transform = (p) => {
    const x = p.x * (e.xScale ?? 1);
    const y = p.y * (e.yScale ?? 1);
    return { x: e.position.x + x * cos - y * sin, y: e.position.y + x * sin + y * cos };
  };
  const out: DxfShape[] = [];
  for (const inner of block.entities) {
    const converted = convert(inner, transform);
    if (converted) out.push(...converted);
  }
  return out;
}

/** Escala aproximada del transform (para radios y alturas de texto). */
function scaleOf(transform: Transform): number {
  const a = transform({ x: 1, y: 0 });
  const b = transform({ x: 0, y: 0 });
  return Math.hypot(a.x - b.x, a.y - b.y) || 1;
}

function bulgedPoints(vertices: (IPoint & { bulge?: number })[], closed: boolean, transform: Transform): Point[] {
  const out: Point[] = [];
  const n = vertices.length;
  const segments = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    const p = vertices[i];
    out.push(transform(p));
    if (i >= segments) continue;
    const q = vertices[(i + 1) % n];
    const bulge = p.bulge ?? 0;
    if (bulge !== 0) out.push(...bulgeSegment(p, q, bulge, transform));
  }
  return out;
}

/** Puntos intermedios de un segmento con bulge (sin los extremos). */
function bulgeSegment(p: Point, q: Point, bulge: number, transform: Transform): Point[] {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const chord = Math.hypot(dx, dy);
  if (chord === 0) return [];
  const sagitta = (bulge * chord) / 2;
  const radius = (chord * chord / 4 + sagitta * sagitta) / (2 * Math.abs(sagitta));
  const nx = -dy / chord;
  const ny = dx / chord;
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const side = Math.sign(sagitta) * radius - sagitta;
  const center = { x: mid.x + nx * side, y: mid.y + ny * side };
  const theta = 4 * Math.atan(bulge);
  const start = Math.atan2(p.y - center.y, p.x - center.x);
  const steps = Math.max(2, Math.ceil(Math.abs(theta) / STEP_RAD));
  const out: Point[] = [];
  for (let k = 1; k < steps; k++) {
    const a = start + (theta * k) / steps;
    out.push(transform({ x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a) }));
  }
  return out;
}

/** ARC: ángulos en grados, antihorario desde el eje X. */
function arcPoints(center: Point, radius: number, startDeg: number, endDeg: number, transform: Transform): Point[] {
  const start = (startDeg * Math.PI) / 180;
  let sweep = ((endDeg - startDeg) * Math.PI) / 180;
  if (sweep <= 0) sweep += 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(sweep / STEP_RAD));
  const out: Point[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = start + (sweep * k) / steps;
    out.push(transform({ x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a) }));
  }
  return out;
}

function boundsOf(shapes: DxfShape[]): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const add = (p: Point, pad = 0) => {
    minX = Math.min(minX, p.x - pad);
    minY = Math.min(minY, p.y - pad);
    maxX = Math.max(maxX, p.x + pad);
    maxY = Math.max(maxY, p.y + pad);
  };
  for (const s of shapes) {
    if (s.kind === 'polyline' || s.kind === 'arc') s.points.forEach((p) => add(p));
    else if (s.kind === 'circle') add(s.center, s.radius);
    else add(s.at, s.height);
  }
  return { minX, minY, maxX, maxY };
}

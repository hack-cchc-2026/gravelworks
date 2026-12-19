/**
 * What was measured on one sheet as an ASCII DXF for AutoCAD (FE-21). Pure: no React, no DOM.
 *
 * Version: DXF R12 (AC1009). It is the one version AutoCAD, LibreCAD and every other reader open
 * without handles, a BLOCK_RECORD table or an OBJECTS section; AC1015 (R2000) needs all of those
 * filled in exactly, and a hand-written file that misses one is refused by AutoCAD as "invalid or
 * incomplete". The price of R12:
 * - Layer names only take A-Z, 0-9, `_`, `-` and `$` (31 characters at most), so the name of the
 *   partida is transliterated: «Muro de hormigón e=20 cm» becomes `MURO_DE_HORMIGON_E_20_CM`.
 * - There is no header variable for units (`$INSUNITS` is R2000+): a TEXT note above the sheet
 *   says the drawing is in metres.
 * - Colours are ACI indices (true colour is R2004+): the nearest one to the partida's colour.
 * The file is pure ASCII with CRLF line ends and no BOM.
 *
 * Coordinates: metres on the ground, from the sheet's size in px, its dpi and its scale (paper
 * inches per real foot), the same conversion as the backend. The sheet's top-left corner is at
 * (0, height) and its bottom-left at (0, 0): DXF's Y axis points up, the image's points down.
 * A sheet without scale has no export: numbers in paper units would read as real ones.
 */
import type { Condition, Page, Point, Shape } from '../api/types';
import { sheetProblem } from '../vista3d/geometry';

/** Metres per real foot. */
const M_PER_FT = 0.3048;
/** A curved line is cut in this many straight pieces. */
const BEZIER_SEGMENTS = 32;
/** Radius of the circle drawn around a count item, in metres. */
export const COUNT_RADIUS_M = 0.1;
/** Longest layer name of a partida; leaves room for the `-HUECOS` suffix within R12's 31. */
const LAYER_NAME_MAX = 24;
const HOLES_SUFFIX = '-HUECOS';
/** Layers that exist in every drawing and are never a partida's. */
const RESERVED_LAYERS = ['0', 'DEFPOINTS'];

/** Why a sheet cannot go to DXF in metres; `null` when it can. */
export type DxfProblem = 'missing_size' | 'missing_scale' | 'invalid_scale' | 'invalid_dpi';

export function dxfProblem(page: Page): DxfProblem | null {
  return sheetProblem(page) as DxfProblem | null;
}

/** Text for a person on why the DXF cannot be made, by reason. */
export function dxfProblemMessage(problem: DxfProblem): string {
  switch (problem) {
    case 'missing_scale':
      return 'La hoja no tiene escala. Fíjala para exportar en metros.';
    case 'invalid_scale':
      return 'La escala de la hoja no es válida. Vuelve a fijarla para exportar en metros.';
    case 'missing_size':
    case 'invalid_dpi':
      return 'La hoja no tiene tamaño ni resolución para pasarla a metros.';
  }
}

// ---------------------------------------------------------------- layers

/** Letters without accents, uppercase, and `_` for anything R12 does not take in a layer name. */
export function layerName(text: string, max = LAYER_NAME_MAX): string {
  const clean = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_$-]+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, max)
    .replace(/[_-]+$/g, '');
  return clean || 'PARTIDA';
}

/** `base`, or `base_2`, `base_3`, … cut to `max`, whichever is not in `used` yet. Adds it to `used`. */
function uniqueName(base: string, used: Set<string>, max: number): string {
  let name = base.slice(0, max);
  for (let n = 2; used.has(name); n += 1) {
    const suffix = `_${n}`;
    name = base.slice(0, max - suffix.length).replace(/[_-]+$/g, '') + suffix;
  }
  used.add(name);
  return name;
}

// ---------------------------------------------------------------- colours

type Rgb = [number, number, number];

function hsv(hue: number, saturation: number, value: number): Rgb {
  const c = value * saturation;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = value - c;
  const [r, g, b] =
    hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return [r + m, g + m, b + m].map((v) => Math.round(v * 255)) as Rgb;
}

/**
 * The AutoCAD Color Index as RGB, built from its rule rather than typed in: 1-6 are the
 * primaries, 8-9 and 250-255 greys, and 10-249 are 24 hues 15 degrees apart, each in five
 * shades, full and pale. 0 (ByBlock), 7 (black or white, depending on the background) and
 * 256 (ByLayer) are left out on purpose.
 */
const ACI: ReadonlyArray<[number, Rgb]> = (() => {
  const table: [number, Rgb][] = [
    [1, [255, 0, 0]],
    [2, [255, 255, 0]],
    [3, [0, 255, 0]],
    [4, [0, 255, 255]],
    [5, [0, 0, 255]],
    [6, [255, 0, 255]],
    [8, [65, 65, 65]],
    [9, [128, 128, 128]],
  ];
  const shades = [1, 0.74, 0.5, 0.41, 0.31];
  for (let index = 10; index <= 249; index += 1) {
    const step = index - 10;
    const hue = Math.floor(step / 10) * 15;
    const shade = shades[Math.floor((step % 10) / 2)];
    table.push([index, hsv(hue, step % 2 === 0 ? 1 : 1 / 3, shade)]);
  }
  [51, 80, 105, 130, 190, 255].forEach((grey, i) => table.push([250 + i, [grey, grey, grey]]));
  return table;
})();

/** The ACI index nearest to a "#RRGGBB" colour; 7 (black or white) when the colour cannot be read. */
export function aciColor(color: string): number {
  const hex = color.trim().replace(/^#/, '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return 7;
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
  let best = 7;
  let bestDistance = Infinity;
  for (const [index, [ar, ag, ab]] of ACI) {
    // Weighted RGB distance ("redmean"): closer to what the eye sees than plain RGB.
    const mean = (r + ar) / 2;
    const distance = (2 + mean / 256) * (r - ar) ** 2 + 4 * (g - ag) ** 2 + (2 + (255 - mean) / 256) * (b - ab) ** 2;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

// ---------------------------------------------------------------- geometry

type Xy = { x: number; y: number };

/** The points of a curved line, cut in straight pieces. Control points are relative to the first point. */
function bezierPath(shape: Shape): Point[] {
  const [p0, p1] = shape.points;
  const [c1, c2] = shape.meta.control_points ?? [];
  if (!p0 || !p1 || !c1 || !c2) return shape.points;
  const xs = [p0.x, p0.x + c1.x, p0.x + c2.x, p1.x];
  const ys = [p0.y, p0.y + c1.y, p0.y + c2.y, p1.y];
  const at = (v: number[], t: number) =>
    (1 - t) ** 3 * v[0] + 3 * (1 - t) ** 2 * t * v[1] + 3 * (1 - t) * t ** 2 * v[2] + t ** 3 * v[3];
  return Array.from({ length: BEZIER_SEGMENTS + 1 }, (_, i) => ({ x: at(xs, i / BEZIER_SEGMENTS), y: at(ys, i / BEZIER_SEGMENTS) }));
}

const isFinitePoint = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y);

// ---------------------------------------------------------------- writing

/** A number as DXF wants it: fixed decimals, never `1e-7` nor `-0`. 0.1 mm is plenty. */
function num(value: number): string {
  const rounded = Math.round(value * 1e4) / 1e4;
  return (rounded === 0 ? 0 : rounded).toFixed(4);
}

/** Only printable ASCII in text values: accents dropped, anything else becomes a space. */
function ascii(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, ' ');
}

class Writer {
  private readonly lines: string[] = [];

  pair(code: number, value: string | number): this {
    this.lines.push(String(code).padStart(3, ' '), typeof value === 'number' ? num(value) : value);
    return this;
  }

  /** An integer value (flags, colours, counts): written without decimals. */
  int(code: number, value: number): this {
    this.lines.push(String(code).padStart(3, ' '), String(Math.trunc(value)).padStart(6, ' '));
    return this;
  }

  point(xy: Xy, base = 10): this {
    return this.pair(base, xy.x).pair(base + 10, xy.y).pair(base + 20, 0);
  }

  polyline(layer: string, points: Xy[], closed: boolean): this {
    this.pair(0, 'POLYLINE').pair(8, layer).int(66, 1).point({ x: 0, y: 0 }).int(70, closed ? 1 : 0);
    for (const p of points) this.pair(0, 'VERTEX').pair(8, layer).point(p).int(70, 0);
    return this.pair(0, 'SEQEND').pair(8, layer);
  }

  toString(): string {
    return this.lines.join('\r\n') + '\r\n';
  }
}

export type DxfInput = { page: Page; shapes: Shape[]; conditions: Condition[] };

/** The sheet's measurements as the text of a DXF R12 file. Throws when the sheet cannot go to metres (see `dxfProblem`). */
export function buildDxf({ page, shapes, conditions }: DxfInput): string {
  const problem = dxfProblem(page);
  if (problem) throw new Error(`The sheet cannot be exported to DXF: ${problem}`);
  const widthPx = page.width_px as number;
  const heightPx = page.height_px as number;
  const metresPerPx = M_PER_FT / ((page.dpi as number) * (page.scale as { value: number }).value);
  const sheet = { width: widthPx * metresPerPx, height: heightPx * metresPerPx };
  const toMetres = (p: Point): Xy => ({ x: p.x * sheet.width, y: (1 - p.y) * sheet.height });

  // Layers: one per partida with shapes on this sheet, in the partidas' order; a holes layer only when needed.
  const byId = new Map(conditions.map((c) => [c.id, c]));
  const drawn = shapes.filter((s) => byId.has(s.condition_id) && s.points.length > 0 && s.points.every(isFinitePoint));
  const used = new Set(RESERVED_LAYERS);
  const layers = new Map<string, { name: string; color: number; holes: string | null }>();
  const ordered = [...conditions].sort((a, b) => a.sort_index - b.sort_index);
  for (const condition of ordered) {
    if (!drawn.some((s) => s.condition_id === condition.id)) continue;
    layers.set(condition.id, { name: uniqueName(layerName(condition.name), used, LAYER_NAME_MAX), color: aciColor(condition.color), holes: null });
  }
  for (const condition of ordered) {
    const layer = layers.get(condition.id);
    const hasHoles = drawn.some((s) => s.condition_id === condition.id && s.type === 'polygon' && (s.meta.backouts ?? []).some((r) => r.length >= 3));
    if (layer && hasHoles) layer.holes = uniqueName(layer.name + HOLES_SUFFIX, used, LAYER_NAME_MAX + HOLES_SUFFIX.length);
  }

  const textHeight = Math.max(0.2, sheet.width * 0.008);
  const scaleN = 12 / (page.scale as { value: number }).value;
  const scaleText = Math.abs(scaleN - Math.round(scaleN)) < 1e-6 ? `, escala 1:${Math.round(scaleN)}` : '';
  const note = ascii(`GravelWorks - ${page.name} - unidades: metros${scaleText}`);

  const out = new Writer();
  out.pair(0, 'SECTION').pair(2, 'HEADER');
  out.pair(9, '$ACADVER').pair(1, 'AC1009');
  out.pair(9, '$INSBASE').point({ x: 0, y: 0 });
  out.pair(9, '$EXTMIN').point({ x: 0, y: 0 });
  out.pair(9, '$EXTMAX').point({ x: sheet.width, y: sheet.height + textHeight * 2 });
  out.pair(9, '$LIMMIN').pair(10, 0).pair(20, 0);
  out.pair(9, '$LIMMAX').pair(10, sheet.width).pair(20, sheet.height + textHeight * 2);
  out.pair(0, 'ENDSEC');

  out.pair(0, 'SECTION').pair(2, 'TABLES');
  out.pair(0, 'TABLE').pair(2, 'LTYPE').int(70, 1);
  out.pair(0, 'LTYPE').pair(2, 'CONTINUOUS').int(70, 0).pair(3, 'Solid line').int(72, 65).int(73, 0).pair(40, 0);
  out.pair(0, 'ENDTAB');
  const layerRows: [string, number][] = [['0', 7]];
  for (const layer of layers.values()) {
    layerRows.push([layer.name, layer.color]);
    if (layer.holes) layerRows.push([layer.holes, layer.color]);
  }
  out.pair(0, 'TABLE').pair(2, 'LAYER').int(70, layerRows.length);
  for (const [name, color] of layerRows) out.pair(0, 'LAYER').pair(2, name).int(70, 0).int(62, color).pair(6, 'CONTINUOUS');
  out.pair(0, 'ENDTAB');
  out.pair(0, 'TABLE').pair(2, 'STYLE').int(70, 1);
  out.pair(0, 'STYLE').pair(2, 'STANDARD').int(70, 0).pair(40, 0).pair(41, 1).pair(50, 0).int(71, 0).pair(42, 0.2).pair(3, 'txt').pair(4, '');
  out.pair(0, 'ENDTAB');
  out.pair(0, 'ENDSEC');

  out.pair(0, 'SECTION').pair(2, 'ENTITIES');
  out.pair(0, 'TEXT').pair(8, '0').point({ x: 0, y: sheet.height + textHeight }).pair(40, textHeight).pair(1, note);
  for (const shape of drawn) {
    const layer = layers.get(shape.condition_id);
    if (!layer) continue;
    switch (shape.type) {
      case 'line':
        if (shape.points.length >= 2) out.polyline(layer.name, shape.points.map(toMetres), false);
        break;
      case 'lineBezier':
        if (shape.points.length >= 2) out.polyline(layer.name, bezierPath(shape).map(toMetres), false);
        break;
      case 'polygon':
        if (shape.points.length < 3) break;
        out.polyline(layer.name, shape.points.map(toMetres), true);
        for (const ring of shape.meta.backouts ?? []) {
          if (layer.holes && ring.length >= 3 && ring.every(isFinitePoint)) out.polyline(layer.holes, ring.map(toMetres), true);
        }
        break;
      case 'countItem': {
        const at = toMetres(shape.points[0]);
        out.pair(0, 'POINT').pair(8, layer.name).point(at);
        out.pair(0, 'CIRCLE').pair(8, layer.name).point(at).pair(40, COUNT_RADIUS_M);
        break;
      }
    }
  }
  out.pair(0, 'ENDSEC');
  out.pair(0, 'EOF');
  return out.toString();
}

/** Starts the download of a DXF text in the browser. */
export function downloadDxf(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/dxf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // The browser may still be reading the blob when the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

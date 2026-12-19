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

/**
 * The AutoCAD Color Index: RGB of indices 0 to 255 (7 is listed as white).
 * 1-6 are the primaries, 8-9 and 250-255 greys, and 10-249 are 24 hues 15 degrees apart, each in
 * five shades, full and pale. 10-249 cross-checked against the default table of ezdxf; the
 * greys 250-255 vary a little between readers, these are the ones of AutoCAD's colour dialog.
 */
export const ACI_RGB: readonly number[] = [
  0x000000, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0xffffff, 0x808080, 0xc0c0c0,
  0xff0000, 0xff7f7f, 0xa50000, 0xa55252, 0x7f0000, 0x7f3f3f, 0x4c0000, 0x4c2626, 0x260000, 0x261313,
  0xff3f00, 0xff9f7f, 0xa52900, 0xa56752, 0x7f1f00, 0x7f4f3f, 0x4c1300, 0x4c2f26, 0x260900, 0x261713,
  0xff7f00, 0xffbf7f, 0xa55200, 0xa57c52, 0x7f3f00, 0x7f5f3f, 0x4c2600, 0x4c3926, 0x261300, 0x261c13,
  0xffbf00, 0xffdf7f, 0xa57c00, 0xa59152, 0x7f5f00, 0x7f6f3f, 0x4c3900, 0x4c4226, 0x261c00, 0x262113,
  0xffff00, 0xffff7f, 0xa5a500, 0xa5a552, 0x7f7f00, 0x7f7f3f, 0x4c4c00, 0x4c4c26, 0x262600, 0x262613,
  0xbfff00, 0xdfff7f, 0x7ca500, 0x91a552, 0x5f7f00, 0x6f7f3f, 0x394c00, 0x424c26, 0x1c2600, 0x212613,
  0x7fff00, 0xbfff7f, 0x52a500, 0x7ca552, 0x3f7f00, 0x5f7f3f, 0x264c00, 0x394c26, 0x132600, 0x1c2613,
  0x3fff00, 0x9fff7f, 0x29a500, 0x67a552, 0x1f7f00, 0x4f7f3f, 0x134c00, 0x2f4c26, 0x092600, 0x172613,
  0x00ff00, 0x7fff7f, 0x00a500, 0x52a552, 0x007f00, 0x3f7f3f, 0x004c00, 0x264c26, 0x002600, 0x132613,
  0x00ff3f, 0x7fff9f, 0x00a529, 0x52a567, 0x007f1f, 0x3f7f4f, 0x004c13, 0x264c2f, 0x002609, 0x132617,
  0x00ff7f, 0x7fffbf, 0x00a552, 0x52a57c, 0x007f3f, 0x3f7f5f, 0x004c26, 0x264c39, 0x002613, 0x13261c,
  0x00ffbf, 0x7fffdf, 0x00a57c, 0x52a591, 0x007f5f, 0x3f7f6f, 0x004c39, 0x264c42, 0x00261c, 0x132621,
  0x00ffff, 0x7fffff, 0x00a5a5, 0x52a5a5, 0x007f7f, 0x3f7f7f, 0x004c4c, 0x264c4c, 0x002626, 0x132626,
  0x00bfff, 0x7fdfff, 0x007ca5, 0x5291a5, 0x005f7f, 0x3f6f7f, 0x00394c, 0x26424c, 0x001c26, 0x132126,
  0x007fff, 0x7fbfff, 0x0052a5, 0x527ca5, 0x003f7f, 0x3f5f7f, 0x00264c, 0x26394c, 0x001326, 0x131c26,
  0x003fff, 0x7f9fff, 0x0029a5, 0x5267a5, 0x001f7f, 0x3f4f7f, 0x00134c, 0x262f4c, 0x000926, 0x131726,
  0x0000ff, 0x7f7fff, 0x0000a5, 0x5252a5, 0x00007f, 0x3f3f7f, 0x00004c, 0x26264c, 0x000026, 0x131326,
  0x3f00ff, 0x9f7fff, 0x2900a5, 0x6752a5, 0x1f007f, 0x4f3f7f, 0x13004c, 0x2f264c, 0x090026, 0x171326,
  0x7f00ff, 0xbf7fff, 0x5200a5, 0x7c52a5, 0x3f007f, 0x5f3f7f, 0x26004c, 0x39264c, 0x130026, 0x1c1326,
  0xbf00ff, 0xdf7fff, 0x7c00a5, 0x9152a5, 0x5f007f, 0x6f3f7f, 0x39004c, 0x42264c, 0x1c0026, 0x211326,
  0xff00ff, 0xff7fff, 0xa500a5, 0xa552a5, 0x7f007f, 0x7f3f7f, 0x4c004c, 0x4c264c, 0x260026, 0x261326,
  0xff00bf, 0xff7fdf, 0xa5007c, 0xa55291, 0x7f005f, 0x7f3f6f, 0x4c0039, 0x4c2642, 0x26001c, 0x261321,
  0xff007f, 0xff7fbf, 0xa50052, 0xa5527c, 0x7f003f, 0x7f3f5f, 0x4c0026, 0x4c2639, 0x260013, 0x26131c,
  0xff003f, 0xff7f9f, 0xa50029, 0xa55267, 0x7f001f, 0x7f3f4f, 0x4c0013, 0x4c262f, 0x260009, 0x261317,
  0x333333, 0x505050, 0x696969, 0x828282, 0xbebebe, 0xffffff,
];

/** Never picked: 0 is ByBlock and 7 is black or white depending on the background. 256 (ByLayer) is not in the table. */
const ACI_SKIP = new Set([0, 7]);

/** The ACI index nearest to a "#RRGGBB" colour; 7 (black or white) when the colour cannot be read. */
export function aciColor(color: string): number {
  const hex = color.trim().replace(/^#/, '');
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return 7;
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
  let best = 7;
  let bestDistance = Infinity;
  for (let index = 1; index < ACI_RGB.length; index += 1) {
    if (ACI_SKIP.has(index)) continue;
    const rgb = ACI_RGB[index];
    const [ar, ag, ab] = [(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff];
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

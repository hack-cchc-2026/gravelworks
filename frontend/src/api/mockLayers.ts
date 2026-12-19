/**
 * Example sheets of other specialties for the sample building (electrical, plumbing and paving), drawn over the same
 * footprint as its architecture so they land on it. They are examples: their names say «Ejemplo» and no third-party
 * sheet is used. The paving sheet carries three real mismatches against the architecture (an access with no sidewalk,
 * an overlap with the building and a parking count that does not match), so the cruce has something to show.
 */
import { BUILDING, buildingLayout, type Pt } from './mockBuilding';
import { MOCK_PLAN, PX_PER_M } from './mockPlan';

export type LayerKind = 'electrical' | 'sanitary' | 'pavement';

export type LayerDrawing = {
  title: string;
  color: string;
  /** Lines of each partida (metres on the sheet). */
  strokes: Record<string, Pt[][]>;
  /** Areas of each partida. */
  areas: Record<string, Pt[][]>;
  /** Count marks of each partida. */
  marks: Record<string, Pt[]>;
};

const at = (x: number, y: number): Pt => [BUILDING.ox + x, BUILDING.oy + y];
const { width: W, depth: D } = BUILDING;
const units = [4, 12, 20].flatMap((x0) => [false, true].map((south) => ({ x0, south })));

/** Parking spaces drawn on the architecture sheet (rev. B): six. The paving sheet counts five. */
export const ARCHITECTURE_PARKING: Pt[] = [0, 1, 2, 3, 4, 5].map((i) => at(4 + i * 2.8, D + 4));

export function layerDrawing(kind: LayerKind): LayerDrawing {
  if (kind === 'electrical') {
    return {
      title: 'ELE-101 Planta eléctrica piso tipo (Ejemplo)',
      color: '#E8590C',
      strokes: {
        'Canalización eléctrica PVC 20 mm': [
          [at(0.6, 7), at(W - 0.6, 7)],
          ...units.map((u) => [at(u.x0 + 4, 7), at(u.x0 + 4, u.south ? 11 : 3)]),
        ],
      },
      areas: {},
      marks: {
        'Centros de luz': [...units.map((u) => at(u.x0 + 4, u.south ? 11 : 3)), at(8, 7), at(16, 7), at(24, 7), at(2, 12)],
        Enchufes: units.flatMap((u) => [at(u.x0 + 1, u.south ? 12.6 : 1.4), at(u.x0 + 7, u.south ? 12.6 : 1.4)]),
      },
    };
  }
  if (kind === 'sanitary') {
    const baths = buildingLayout('floorB').fixtures.filter((f) => f.kind === 'wc');
    return {
      title: 'SAN-101 Planta sanitaria piso tipo (Ejemplo)',
      color: '#1971C2',
      strokes: {
        'Cañería de alcantarillado PVC 110 mm': [[at(4.5, 6.4), at(W - 0.6, 6.4)], ...baths.map((f) => [[f.c[0] - BUILDING.ox, f.c[1] - BUILDING.oy] as Pt, at(f.c[0] - BUILDING.ox, 6.4)].map((p, i) => (i === 0 ? at(p[0], p[1]) : p)))],
        'Cañería de agua potable cobre 3/4"': [[at(4.5, 7.6), at(W - 0.6, 7.6)], ...baths.map((f) => [at(f.c[0] - BUILDING.ox + 0.5, f.c[1] - BUILDING.oy), at(f.c[0] - BUILDING.ox + 0.5, 7.6)])],
      },
      areas: {},
      marks: { 'Llaves de paso': baths.map((f) => at(f.c[0] - BUILDING.ox + 0.5, f.c[1] - BUILDING.oy + 0.4)) },
    };
  }
  return {
    title: 'PAV-101 Pavimentación y veredas (Ejemplo)',
    color: '#5F3DC4',
    strokes: {},
    areas: {
      'Vereda de hormigón': [
        [at(-2, -3), at(W + 2.2, -3), at(W + 2.2, -1), at(-2, -1)],
        [at(W + 0.2, -1), at(W + 2.2, -1), at(W + 2.2, D + 1), at(W + 0.2, D + 1)],
        // The south sidewalk starts at x = 12 m: it never reaches the door of the lobby, at x = 2 m.
        [at(12, D + 0.6), at(W + 0.2, D + 0.6), at(W + 0.2, D + 2.4), at(12, D + 2.4)],
      ],
      // The first parking bay runs 2.2 m into the building: an overlap.
      'Pavimento de estacionamientos': [[at(W - 8, D - 3), at(W + 6, D - 3), at(W + 6, D + 10), at(W - 8, D + 10)]],
    },
    marks: { Estacionamientos: [0, 1, 2, 3, 4].map((i) => at(W - 5 + i * 2.2, D + 6)) },
  };
}

const P = (m: number) => Math.round(m * PX_PER_M * 10) / 10;
const esc = (text: string) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The sheet as a picture: the footprint in light grey (to align by) and the specialty in its colour. */
export function layerPlanDataUrl(kind: LayerKind): string {
  const { width: w, height: h } = MOCK_PLAN;
  const drawing = layerDrawing(kind);
  const path = (pts: Pt[], close = false) => pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${P(x)} ${P(y)}`).join('') + (close ? 'Z' : '');
  const layout = buildingLayout('floorB');
  const walls = layout.walls.map((p) => `M${P(p.a[0])} ${P(p.a[1])}L${P(p.b[0])} ${P(p.b[1])}`).join('');
  const strokes = Object.values(drawing.strokes).flat().map((s) => `<path d="${path(s)}"/>`).join('');
  const areas = Object.values(drawing.areas).flat().map((a) => `<path d="${path(a, true)}" fill="${drawing.color}" fill-opacity="0.15"/>`).join('');
  const marks = Object.values(drawing.marks).flat().map(([x, y]) => `<circle cx="${P(x)}" cy="${P(y)}" r="${kind === 'pavement' ? 56 : 30}" fill="#fff" stroke="${drawing.color}" stroke-width="10"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<rect width="${w}" height="${h}" fill="#ffffff"/>
<rect x="300" y="300" width="${w - 600}" height="${h - 600}" fill="none" stroke="#9ca3af" stroke-width="8"/>
<path d="${walls}" stroke="#d1d5db" stroke-width="${P(0.2)}" fill="none"/>
<g stroke="${drawing.color}" stroke-width="14" fill="none" stroke-linecap="round">${strokes}</g>
${areas}${marks}
<text x="${P(BUILDING.ox)}" y="${P(BUILDING.oy + BUILDING.depth + 12)}" font-family="Arial, Helvetica, sans-serif" font-size="56" font-weight="700" fill="${drawing.color}">${esc(drawing.title)}</text>
<text x="${P(BUILDING.ox)}" y="${P(BUILDING.oy + BUILDING.depth + 13.2)}" font-family="Arial, Helvetica, sans-serif" font-size="44" fill="#6b7280">Hoja de ejemplo para probar las capas. No es un plano real.</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

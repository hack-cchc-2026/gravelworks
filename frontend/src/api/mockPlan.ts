/** Synthetic floor plans for the in-memory API, so the viewer has something to show without a backend. */
import {
  BUILDING,
  buildingLayout,
  COLUMN_SIZE,
  PARTITION_THICKNESS,
  WALL_THICKNESS,
  type BuildingSheet,
  type Door,
  type Fixture,
  type Piece,
  type Pt,
} from './mockBuilding';

export const MOCK_PLAN = { width: 7200, height: 4800, dpi: 200 } as const;

/** Pixels per metre at 1:100 and 200 dpi: 1 m on the ground is 1 cm on paper (78,74 px). */
export const PX_PER_M = MOCK_PLAN.dpi / 0.0254 / 100;

const P = (metres: number): number => Math.round(metres * PX_PER_M * 10) / 10;
const esc = (text: string) => text.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
const dataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
const comma = (value: number) => value.toFixed(2).replace('.', ',');

/** Axis labels of the sheet border: about 12 px on screen when the whole sheet fits a 1280 px window. */
const AXIS_FONT = 90;
const AXIS_TICK = 40;
const AXIS_LABEL_Y = 300 - AXIS_TICK - 16;
const AXIS_LABEL_X = 300 - AXIS_TICK - 16;

/** Metric grid: a light line every 1 m and a firmer one every 5 m, labelled every 10 m, over the sheet frame. */
function metricGrid(): string {
  const { width: W, height: H } = MOCK_PLAN;
  const minor: string[] = [];
  const major: string[] = [];
  const labels: string[] = [];
  const ticks: string[] = [];
  for (let k = 0; k * PX_PER_M < W; k += 1) {
    const x = Math.round(k * PX_PER_M * 10) / 10;
    if (x < 300 || x > W - 300) continue;
    (k % 5 === 0 ? major : minor).push(`M${x} 300V${H - 300}`);
    if (k % 10 === 0) {
      labels.push(`<text x="${x}" y="${AXIS_LABEL_Y}" text-anchor="middle">${k} m</text>`);
      ticks.push(`M${x} ${300 - AXIS_TICK}V300`);
    }
  }
  for (let k = 0; k * PX_PER_M < H; k += 1) {
    const y = Math.round(k * PX_PER_M * 10) / 10;
    if (y < 300 || y > H - 300) continue;
    (k % 5 === 0 ? major : minor).push(`M300 ${y}H${W - 300}`);
    if (k % 10 === 0) {
      labels.push(`<text x="${AXIS_LABEL_X}" y="${y + AXIS_FONT / 3}" text-anchor="end">${k} m</text>`);
      ticks.push(`M${300 - AXIS_TICK} ${y}H300`);
    }
  }
  return `<g fill="none"><path d="${minor.join('')}" stroke="#eceef1" stroke-width="2"/><path d="${major.join('')}" stroke="#d3d8df" stroke-width="3.5"/></g>
<path d="${ticks.join('')}" fill="none" stroke="#374151" stroke-width="8"/>
<g font-family="Arial, Helvetica, sans-serif" font-size="${AXIS_FONT}" font-weight="700" fill="#374151">${labels.join('')}</g>`;
}

function titleBlock(lines: [string, string, string]): string {
  const { width: W, height: H } = MOCK_PLAN;
  return `<g>
  <rect x="${W - 2300}" y="${H - 1100}" width="2000" height="800" fill="#fff" stroke="#1f2937" stroke-width="8"/>
  <path d="M${W - 2300} ${H - 800} H${W - 300} M${W - 2300} ${H - 550} H${W - 300}" stroke="#1f2937" stroke-width="5"/>
  <g font-family="Arial, Helvetica, sans-serif" fill="#111827">
    <text x="${W - 2240}" y="${H - 890}" font-size="110" font-weight="700">${esc(lines[0])}</text>
    <text x="${W - 2240}" y="${H - 640}" font-size="80">${esc(lines[1])}</text>
    <text x="${W - 2240}" y="${H - 400}" font-size="80">${esc(lines[2])}</text>
  </g>
</g>`;
}

/** Plan of the neighbourhood hall: the original sample sheet. */
export function syntheticPlanDataUrl(title: string, sheet: string): string {
  const { width: W, height: H } = MOCK_PLAN;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#fdfdfb"/>
${metricGrid()}
<rect x="300" y="300" width="${W - 600}" height="${H - 600}" fill="none" stroke="#1f2937" stroke-width="12"/>
<g fill="none" stroke="#111827" stroke-width="18" stroke-linejoin="miter">
  <path d="M1200 1000 H5200 V2400 H4200 V3600 H1200 Z"/>
  <path d="M2600 1000 V2200 M1200 2200 H3400 M3400 2200 V3600 M4200 2400 H3400" stroke-width="10"/>
  <rect x="1500" y="2500" width="900" height="700" stroke-width="6" stroke-dasharray="30 20"/>
</g>
<g fill="none" stroke="#6b7280" stroke-width="5">
  <path d="M1200 780 H5200 M1200 730 V830 M5200 730 V830"/>
  <path d="M940 1000 V3600 M890 1000 H990 M890 3600 H990"/>
  <circle cx="1900" cy="1600" r="60"/><circle cx="3900" cy="1600" r="60"/><circle cx="4700" cy="1600" r="60"/>
  <circle cx="2300" cy="2900" r="60"/><circle cx="3800" cy="3000" r="60"/>
</g>
<g font-family="Arial, Helvetica, sans-serif" fill="#374151">
  <text x="3200" y="740" font-size="90" text-anchor="middle">50,80 m</text>
  <text x="900" y="2300" font-size="90" text-anchor="middle" transform="rotate(-90 900 2300)">33,02 m</text>
  <text x="1850" y="1650" font-size="80" text-anchor="middle" dy="220">SALA 1</text>
  <text x="3900" y="1650" font-size="80" text-anchor="middle" dy="220">SALA 2</text>
  <text x="2300" y="3350" font-size="80" text-anchor="middle">BODEGA</text>
</g>
${titleBlock([title, `PLANTA GENERAL · ${sheet}`, 'ESCALA 1:100 · PLANO DE EJEMPLO'])}
</svg>`;
  return dataUrl(svg);
}

// ---- Residential building -------------------------------------------------------------------

const STROKE = '#4b5563';

function pieceRect(piece: Piece, thickness: number, fill: string): string {
  const horizontal = Math.abs(piece.a[1] - piece.b[1]) < 1e-9;
  const half = thickness / 2;
  const startExt = piece.capA ? half : 0;
  const endExt = piece.capB ? half : 0;
  const [x1, y1, x2, y2] = horizontal
    ? [piece.a[0] - startExt, piece.a[1] - half, piece.b[0] + endExt, piece.b[1] + half]
    : [piece.a[0] - half, piece.a[1] - startExt, piece.b[0] + half, piece.b[1] + endExt];
  return `<rect x="${P(x1)}" y="${P(y1)}" width="${P(x2 - x1)}" height="${P(y2 - y1)}" fill="${fill}"/>`;
}

function doorSvg(door: Door): string {
  const { c, w, swing: s } = door;
  const [hx, hy, lx, ly, jx, jy] = door.horizontal
    ? [c[0] - w / 2, c[1], c[0] - w / 2, c[1] + s * w, c[0] + w / 2, c[1]]
    : [c[0], c[1] - w / 2, c[0] + s * w, c[1] - w / 2, c[0], c[1] + w / 2];
  const sweep = door.horizontal ? (s > 0 ? 0 : 1) : s > 0 ? 1 : 0;
  return `<path d="M${P(hx)} ${P(hy)}L${P(lx)} ${P(ly)}" stroke="#111827" stroke-width="5"/><path d="M${P(lx)} ${P(ly)}A${P(w)} ${P(w)} 0 0 ${sweep} ${P(jx)} ${P(jy)}" stroke="#6b7280" stroke-width="3"/>`;
}

function fixtureSvg(fixture: Fixture): string {
  const [cx, cy] = fixture.c;
  const x = P(cx);
  const y = P(cy);
  switch (fixture.kind) {
    case 'shower':
      return `<rect x="${x - P(0.4)}" y="${y - P(0.4)}" width="${P(0.8)}" height="${P(0.8)}"/><path d="M${x - P(0.4)} ${y - P(0.4)}L${x + P(0.4)} ${y + P(0.4)}M${x + P(0.4)} ${y - P(0.4)}L${x - P(0.4)} ${y + P(0.4)}"/><circle cx="${x}" cy="${y}" r="${P(0.07)}"/>`;
    case 'wc':
      return `<rect x="${x - P(0.19)}" y="${y - P(0.35)}" width="${P(0.38)}" height="${P(0.17)}"/><ellipse cx="${x}" cy="${y + P(0.03)}" rx="${P(0.17)}" ry="${P(0.24)}"/>`;
    case 'basin':
      return `<rect x="${x - P(0.25)}" y="${y - P(0.2)}" width="${P(0.5)}" height="${P(0.4)}" rx="${P(0.06)}"/><circle cx="${x}" cy="${y}" r="${P(0.1)}"/>`;
    default:
      return `<rect x="${x - P(0.6)}" y="${y - P(0.25)}" width="${P(1.2)}" height="${P(0.5)}"/><rect x="${x - P(0.52)}" y="${y - P(0.18)}" width="${P(0.5)}" height="${P(0.36)}" rx="${P(0.05)}"/><rect x="${x + P(0.02)}" y="${y - P(0.18)}" width="${P(0.5)}" height="${P(0.36)}" rx="${P(0.05)}"/>`;
  }
}

/** A dimension line with ticks and its value, horizontal (`along` x) or vertical (`along` y). */
function dimension(from: Pt, to: Pt, text: string): string {
  const horizontal = Math.abs(from[1] - to[1]) < 1e-9;
  const [x1, y1, x2, y2] = [P(from[0]), P(from[1]), P(to[0]), P(to[1])];
  const tick = 18;
  const ticks = `M${x1 - tick} ${y1 + tick}L${x1 + tick} ${y1 - tick}M${x2 - tick} ${y2 + tick}L${x2 + tick} ${y2 - tick}`;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const label = horizontal
    ? `<text x="${mx}" y="${my - 18}" text-anchor="middle" fill="#374151" stroke="none">${text}</text>`
    : `<text x="${mx - 18}" y="${my}" text-anchor="middle" fill="#374151" stroke="none" transform="rotate(-90 ${mx - 18} ${my})">${text}</text>`;
  return `<path d="M${x1} ${y1}L${x2} ${y2}${ticks}"/>${label}`;
}

function dimensionChains(chainX: number[], chainY: number[], width: number, depth: number): string {
  const { ox, oy } = BUILDING;
  const top = oy - 1.4;
  const topAll = oy - 2.9;
  const left = ox - 1.4;
  const leftAll = ox - 2.9;
  const parts: string[] = [];
  for (let i = 1; i < chainX.length; i += 1) {
    parts.push(dimension([ox + chainX[i - 1], top], [ox + chainX[i], top], comma(chainX[i] - chainX[i - 1])));
  }
  for (let i = 1; i < chainY.length; i += 1) {
    parts.push(dimension([left, oy + chainY[i - 1]], [left, oy + chainY[i]], comma(chainY[i] - chainY[i - 1])));
  }
  parts.push(dimension([ox, topAll], [ox + width, topAll], `${comma(width)} m`));
  parts.push(dimension([leftAll, oy], [leftAll, oy + depth], `${comma(depth)} m`));
  const extension = [...chainX.map((x) => `M${P(ox + x)} ${P(oy - 0.3)}V${P(topAll - 0.3)}`), ...chainY.map((y) => `M${P(ox - 0.3)} ${P(oy + y)}H${P(leftAll - 0.3)}`)];
  return `<g fill="none" stroke="#6b7280" stroke-width="4">${parts.join('')}<path d="${extension.join('')}" stroke-width="2.5"/></g>`;
}

const REVISIONS: Record<BuildingSheet, string[]> = {
  floorA: ['REV. A: emisión inicial'],
  floorB: [
    'REV. B: tabiques de dormitorio corridos 0,80 m hacia el interior',
    'Pilar adicional en el eje 16 de la fachada norte',
    'Caja del ascensor ampliada a 2,20 x 2,40 m',
    'Se retiran 2 lavaplatos (deptos. 105 y 106)',
  ],
  foundations: ['Radier e=10 cm bajo el edificio, con 0,50 m de vuelo'],
};

/** Plan of the sample residential building: typical floor (rev. A or B) or foundations. */
export function buildingPlanDataUrl(title: string, sheet: string, kind: BuildingSheet): string {
  const { width: W, height: H } = MOCK_PLAN;
  const { ox, oy, width, depth } = BUILDING;
  const layout = buildingLayout(kind);
  const columns = layout.columns
    .map(([cx, cy]) => `<rect x="${P(cx - COLUMN_SIZE / 2)}" y="${P(cy - COLUMN_SIZE / 2)}" width="${P(COLUMN_SIZE)}" height="${P(COLUMN_SIZE)}" fill="#111827"/>`)
    .join('');
  const ring = (points: Pt[]) => points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${P(x)} ${P(y)}`).join('') + 'Z';

  const notes = REVISIONS[kind]
    .map((line, i) => `<text x="${P(ox)}" y="${P(oy + depth + 6.2) + i * 62}" font-size="46"${i === 0 ? ' font-weight="700"' : ''}>${esc(line)}</text>`)
    .join('');

  const floor = `
<path d="${ring(layout.slab)}" fill="#ffffff" fill-opacity="0.6"/>
<g font-family="Arial, Helvetica, sans-serif" fill="#6b7280" text-anchor="middle">${layout.labels
    .map((l) => `<text x="${P(l.c[0])}" y="${P(l.c[1])}" font-size="${l.size}">${esc(l.text)}</text>`)
    .join('')}</g>
<g fill="none" stroke="#9ca3af" stroke-width="4" stroke-dasharray="26 16">${layout.slabBackouts
    .map((r) => `<path d="${ring(r)}"/>`)
    .join('')}<path d="M${P(ox + 0.9)} ${P(oy + 0.9)}L${P(ox + 3.1)} ${P(oy + 5.1)}M${P(ox + 3.1)} ${P(oy + 0.9)}L${P(ox + 0.9)} ${P(oy + 5.1)}"/></g>
<g fill="#fff" stroke="${STROKE}" stroke-width="3.5">${layout.fixtures.map(fixtureSvg).join('')}</g>
<g fill="none">${layout.doors.map(doorSvg).join('')}</g>
${layout.partitions.map((p) => pieceRect(p, PARTITION_THICKNESS, '#6b7280')).join('')}
${layout.walls.map((p) => pieceRect(p, WALL_THICKNESS, '#1f2937')).join('')}
${columns}
${dimensionChains(layout.chainX, layout.chainY, width, depth)}`;

  const foundations = `
<defs><pattern id="hatch" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V44" stroke="#9ca3af" stroke-width="3"/></pattern></defs>
<path d="${ring(layout.raft)}" fill="url(#hatch)" stroke="#1f2937" stroke-width="8"/>
<g stroke="#374151" stroke-width="12" stroke-dasharray="40 24" opacity="0.7">${layout.walls
    .map((p) => `<path d="M${P(p.a[0])} ${P(p.a[1])}L${P(p.b[0])} ${P(p.b[1])}"/>`)
    .join('')}</g>
${columns}
<g font-family="Arial, Helvetica, sans-serif" fill="#374151" font-size="54" text-anchor="middle">
  <text x="${P(ox + width / 2)}" y="${P(oy + depth / 2)}" font-weight="700" fill="#111827" font-size="70">RADIER e=10 cm</text>
</g>
<g fill="none" stroke="#6b7280" stroke-width="4" font-size="48" font-family="Arial, Helvetica, sans-serif">${dimension([ox - 0.5, oy - 1.6], [ox + width + 0.5, oy - 1.6], `${comma(width + 1)} m`)}</g>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#fdfdfb"/>
${metricGrid()}
<rect x="300" y="300" width="${W - 600}" height="${H - 600}" fill="none" stroke="#1f2937" stroke-width="12"/>
<g font-family="Arial, Helvetica, sans-serif" font-size="46" fill="#374151">${kind === 'foundations' ? foundations : floor}</g>
<g font-family="Arial, Helvetica, sans-serif" fill="#374151">${notes}</g>
${titleBlock([title, sheet, 'ESCALA 1:100 · PLANO DE EJEMPLO'])}
</svg>`;
  return dataUrl(svg);
}

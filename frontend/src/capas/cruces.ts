/**
 * Cruce de especialidades: compara lo medido en la hoja de arquitectura con lo medido en la de pavimentación del mismo
 * nivel, ya alineadas por sus 2 puntos (align.ts), y dice dónde no cuadran. Es geometría pura sobre lo que hay medido:
 * una regla que no tiene datos en las hojas se informa como «No verificable con estas hojas», nunca como cumple.
 *
 * Qué partida es qué se lee del nombre de la partida («Muro…», «Puerta…», «Estacionamientos», «Vereda»). El edificio
 * es el rectángulo que encierra la losa (o los muros) de arquitectura.
 */
import type { ApiClient } from '../api/client';
import type { Condition, Page, Point, Shape } from '../api/types';
import { paths } from '../app/paths';
import { applySimilarity, type Similarity } from '../vista3d/building/similarity';
import { placementOf, resolveSheets } from './resolve';
import { readCapasState } from './store';

export type Gravedad = 'alta' | 'media' | 'baja';

/** Forma que consume la revisión del proyecto. `ubicacion` es un punto normalizado (0..1) de la hoja `hojaId`. */
export type Hallazgo = {
  id: string;
  tipo: 'inconsistencia';
  gravedad: Gravedad;
  titulo: string;
  detalle: string;
  origen: { modulo: 'capas'; ref: string };
  enlace: string;
  ubicacion: { hojaId: string; x: number; y: number };
};

export const NO_VERIFICABLE = 'No verificable con estas hojas';

export type ReglaId = 'traslape' | 'acceso' | 'estacionamientos' | 'borde' | 'cotas';
export type Regla = { id: ReglaId; titulo: string; estado: 'cumple' | 'descuadra' | 'no_verificable'; nota: string };

export type Tolerancias = {
  /** Cuánto puede entrar el pavimento en el edificio sin contarse, en metros. */
  traslapeM: number;
  /** Distancia máxima de una vereda o pavimento a un acceso, en metros. */
  accesoM: number;
  /** Diferencia máxima entre un borde de pavimento y el deslinde o la línea de edificación, en metros. */
  bordeM: number;
  /** Rango de NPT menos rasante de acceso, en metros. */
  nptMinM: number;
  nptMaxM: number;
};

export const TOLERANCIAS: Tolerancias = { traslapeM: 0.1, accesoM: 1, bordeM: 0.2, nptMinM: 0, nptMaxM: 0.2 };

export type Hoja = { page: Page; shapes: Shape[]; conditions: Condition[] };

export type ResultadoPar = { arquitecturaId: string; pavimentacionId: string; alineada: boolean; reglas: Regla[]; hallazgos: Hallazgo[] };

type V = { x: number; y: number };

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const M_PER_FT = 0.3048;

/** Metros por pixel de la hoja, o `null` sin escala, resolución o tamaño. */
export function metersPerPx(page: Page): number | null {
  const dpi = page.dpi;
  const scale = page.scale?.value;
  if (!page.width_px || !page.height_px || !dpi || !scale || !(dpi > 0) || !(scale > 0)) return null;
  return M_PER_FT / (dpi * scale);
}

const pick = (hoja: Hoja, words: RegExp, types?: Shape['type'][]) => {
  const ids = new Set(hoja.conditions.filter((c) => words.test(fold(c.name))).map((c) => c.id));
  return hoja.shapes.filter((s) => ids.has(s.condition_id) && (!types || types.includes(s.type)));
};
const nameOf = (hoja: Hoja, shape: Shape) => hoja.conditions.find((c) => c.id === shape.condition_id)?.name ?? '';

const shoelace = (ring: V[]) => Math.abs(ring.reduce((sum, p, i) => sum + (p.x * ring[(i + 1) % ring.length].y - ring[(i + 1) % ring.length].x * p.y), 0)) / 2;
const centroid = (points: V[]): V => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length });

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (points: V[]): Box | null =>
  points.length === 0 ? null : { x0: Math.min(...points.map((p) => p.x)), y0: Math.min(...points.map((p) => p.y)), x1: Math.max(...points.map((p) => p.x)), y1: Math.max(...points.map((p) => p.y)) };

/** Sutherland-Hodgman: the polygon cut to a rectangle. */
export function clipToBox(ring: V[], box: Box): V[] {
  const edges: [(p: V) => boolean, (a: V, b: V) => V][] = [
    [(p) => p.x >= box.x0, (a, b) => ({ x: box.x0, y: a.y + ((b.y - a.y) * (box.x0 - a.x)) / (b.x - a.x) })],
    [(p) => p.x <= box.x1, (a, b) => ({ x: box.x1, y: a.y + ((b.y - a.y) * (box.x1 - a.x)) / (b.x - a.x) })],
    [(p) => p.y >= box.y0, (a, b) => ({ y: box.y0, x: a.x + ((b.x - a.x) * (box.y0 - a.y)) / (b.y - a.y) })],
    [(p) => p.y <= box.y1, (a, b) => ({ y: box.y1, x: a.x + ((b.x - a.x) * (box.y1 - a.y)) / (b.y - a.y) })],
  ];
  let out = ring;
  for (const [inside, cut] of edges) {
    const input = out;
    out = [];
    input.forEach((cur, i) => {
      const prev = input[(i + input.length - 1) % input.length];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cut(prev, cur));
        out.push(cur);
      } else if (inside(prev)) out.push(cut(prev, cur));
    });
    if (out.length === 0) break;
  }
  return out;
}

function distToSegment(p: V, a: V, b: V): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function insideRing(p: V, ring: V[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    if (ring[i].y > p.y !== ring[j].y > p.y && p.x < ((ring[j].x - ring[i].x) * (p.y - ring[i].y)) / (ring[j].y - ring[i].y) + ring[i].x) inside = !inside;
  }
  return inside;
}

/** Distance from a point to a surface (0 inside it) or to a line. */
const distToRing = (p: V, ring: V[]) => (insideRing(p, ring) ? 0 : Math.min(...ring.map((a, i) => distToSegment(p, a, ring[(i + 1) % ring.length]))));
const distToPolyline = (p: V, line: V[]) => Math.min(...line.slice(1).map((b, i) => distToSegment(p, line[i], b)));

const distToBoxEdge = (p: V, b: Box) => {
  const inside = p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
  const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1);
  const dy = Math.max(b.y0 - p.y, 0, p.y - b.y1);
  return inside ? Math.min(p.x - b.x0, b.x1 - p.x, p.y - b.y0, b.y1 - p.y) : Math.hypot(dx, dy);
};

const comma = (value: number, digits = 2) => value.toFixed(digits).replace('.', ',');

/** El último número de un nombre como «NPT +0,15 m» o «Rasante de acceso 0,00». */
export function cotaDe(name: string): number | null {
  const found = [...name.replace(',', '.').matchAll(/[+-]?\d+(?:\.\d+)?/g)].pop();
  return found ? Number(found[0]) : null;
}

export type CrucesInput = {
  arquitectura: Hoja;
  pavimentacion: Hoja;
  /** De píxeles de la hoja de pavimentación a píxeles de la de arquitectura. */
  transform: Similarity;
  alineada?: boolean;
  projectId: string;
  tolerancias?: Partial<Tolerancias>;
};

const PAVED = /pavimento|vereda|acera|calzada|calle|radier exterior/;
const SURFACE = /pavimento|vereda|acera|calzada|calle/;

/** Compara las dos hojas y devuelve, regla por regla, lo que cuadra, lo que no y lo que no se puede verificar. */
export function crucePar(input: CrucesInput): ResultadoPar {
  const { arquitectura: arq, pavimentacion: pav, transform, projectId } = input;
  const tol = { ...TOLERANCIAS, ...input.tolerancias };
  const hojaId = arq.page.id;
  const link = paths.page(projectId, hojaId);
  const mArq = metersPerPx(arq.page);
  const mPav = metersPerPx(pav.page);
  const reglas: Regla[] = [];
  const hallazgos: Hallazgo[] = [];
  const titulos: Record<ReglaId, string> = {
    traslape: 'El edificio no se monta sobre el pavimento',
    acceso: 'Cada acceso llega a una vereda o pavimento',
    estacionamientos: 'Los estacionamientos de ambas hojas calzan',
    borde: 'Los bordes de pavimento calzan con el deslinde',
    cotas: 'El NPT calza con la rasante del acceso',
  };
  const sinDatos = (id: ReglaId, motivo: string) => reglas.push({ id, titulo: titulos[id], estado: 'no_verificable', nota: `${NO_VERIFICABLE}: ${motivo}` });
  const cumple = (id: ReglaId, nota: string) => reglas.push({ id, titulo: titulos[id], estado: 'cumple', nota });
  const descuadra = (id: ReglaId, nota: string) => reglas.push({ id, titulo: titulos[id], estado: 'descuadra', nota });
  let counter = 0;
  const add = (id: ReglaId, gravedad: Gravedad, titulo: string, detalle: string, at: V) => {
    counter += 1;
    const w = (arq.page.width_px ?? 1) * (mArq ?? 1);
    const h = (arq.page.height_px ?? 1) * (mArq ?? 1);
    hallazgos.push({
      id: `cruce-${arq.page.id}-${pav.page.id}-${id}-${counter}`,
      tipo: 'inconsistencia',
      gravedad,
      titulo,
      detalle,
      origen: { modulo: 'capas', ref: `${id}:${pav.page.id}` },
      enlace: link,
      ubicacion: { hojaId, x: Math.min(1, Math.max(0, at.x / w)), y: Math.min(1, Math.max(0, at.y / h)) },
    });
  };

  if (mArq === null || mPav === null) {
    for (const id of Object.keys(titulos) as ReglaId[]) sinDatos(id, 'falta la escala de una de las hojas.');
    return { arquitecturaId: hojaId, pavimentacionId: pav.page.id, alineada: input.alineada ?? true, reglas, hallazgos };
  }
  // Everything in meters of the architecture sheet.
  const aM = (p: Point): V => ({ x: p.x * (arq.page.width_px as number) * mArq, y: p.y * (arq.page.height_px as number) * mArq });
  const pM = (p: Point): V => {
    const q = applySimilarity(transform, { x: p.x * (pav.page.width_px as number), y: p.y * (pav.page.height_px as number) });
    return { x: q.x * mArq, y: q.y * mArq };
  };

  const losas = pick(arq, /losa/, ['polygon']);
  const muros = pick(arq, /muro/, ['line']);
  const base = (losas.length > 0 ? losas : muros).flatMap((s) => s.points.map(aM));
  const footprint = boxOf(base);
  const surfaces = pick(pav, SURFACE, ['polygon']).map((s) => ({ shape: s, ring: s.points.map(pM) }));
  const surfaceLines = pick(pav, /vereda|acera/, ['line', 'lineBezier']).map((s) => s.points.map(pM));

  // 1. Overlap of the building with the pavement.
  const paved = pick(pav, PAVED, ['polygon']).map((s) => ({ shape: s, ring: s.points.map(pM) }));
  if (!footprint || paved.length === 0) sinDatos('traslape', !footprint ? 'arquitectura no tiene losa ni muros medidos.' : 'pavimentación no tiene áreas medidas.');
  else {
    const inner: Box = { x0: footprint.x0 + tol.traslapeM, y0: footprint.y0 + tol.traslapeM, x1: footprint.x1 - tol.traslapeM, y1: footprint.y1 - tol.traslapeM };
    let found = 0;
    for (const { shape, ring } of paved) {
      if (ring.length < 3) continue;
      const cut = clipToBox(ring, inner);
      const area = cut.length >= 3 ? shoelace(cut) : 0;
      if (area < 0.01) continue;
      found += 1;
      add('traslape', area > 5 ? 'alta' : 'media', 'El pavimento entra en el edificio', `«${nameOf(pav, shape)}» se traslapa ${comma(area, 1)} m² con el edificio de arquitectura (tolerancia ${comma(tol.traslapeM)} m).`, centroid(cut));
    }
    if (found > 0) descuadra('traslape', `${found} traslape${found === 1 ? '' : 's'}.`);
    else cumple('traslape', `Ningún pavimento entra más de ${comma(tol.traslapeM)} m en el edificio.`);
  }

  // 2. Every access reaches a pavement or sidewalk.
  const puertas = pick(arq, /puerta|acceso/, ['countItem']);
  const accesos = footprint ? puertas.map((s) => aM(s.points[0])).filter((p) => distToBoxEdge(p, footprint) <= 0.6) : [];
  if (accesos.length === 0 || (surfaces.length === 0 && surfaceLines.length === 0)) {
    sinDatos('acceso', accesos.length === 0 ? 'arquitectura no tiene puertas medidas en el muro exterior.' : 'pavimentación no tiene veredas ni pavimentos medidos.');
  } else {
    let found = 0;
    accesos.forEach((door, i) => {
      const nearest = Math.min(...surfaces.map((s) => distToRing(door, s.ring)), ...surfaceLines.map((l) => distToPolyline(door, l)));
      if (nearest <= tol.accesoM) return;
      found += 1;
      add('acceso', 'alta', 'Acceso sin vereda ni pavimento', `La puerta de acceso ${i + 1} queda a ${comma(nearest, 1)} m del pavimento o vereda más cercano (máximo ${comma(tol.accesoM, 1)} m).`, door);
    });
    if (found > 0) descuadra('acceso', `${found} de ${accesos.length} accesos sin pavimento.`);
    else cumple('acceso', `${accesos.length} acceso${accesos.length === 1 ? '' : 's'} con pavimento a menos de ${comma(tol.accesoM, 1)} m.`);
  }

  // 3. Parking counts.
  const parkA = pick(arq, /^estacionamiento/);
  const parkP = pick(pav, /^estacionamiento/);
  if (parkA.length === 0 || parkP.length === 0) sinDatos('estacionamientos', `${parkA.length === 0 ? 'arquitectura' : 'pavimentación'} no tiene estacionamientos medidos.`);
  else if (parkA.length === parkP.length) cumple('estacionamientos', `Ambas hojas cuentan ${parkA.length}.`);
  else {
    descuadra('estacionamientos', `Arquitectura ${parkA.length}, pavimentación ${parkP.length}.`);
    const spot = centroid([...parkA.flatMap((s) => s.points.map(aM)), ...parkP.flatMap((s) => s.points.map(pM))]);
    add('estacionamientos', 'media', 'Los estacionamientos no calzan', `Arquitectura cuenta ${parkA.length} estacionamientos y pavimentación ${parkP.length}.`, spot);
  }

  // 4. Pavement edges against the property line / building line.
  const lines = pick(arq, /deslinde|linea de edificacion|linea oficial/, ['line']).map((s) => s.points.map(aM));
  if (lines.length === 0 || paved.length === 0) sinDatos('borde', lines.length === 0 ? 'arquitectura no tiene deslinde ni línea de edificación medidos.' : 'pavimentación no tiene áreas medidas.');
  else {
    let found = 0;
    for (const { shape, ring } of paved) {
      let worst: { d: number; at: V } | null = null;
      for (const vertex of ring) {
        const d = Math.min(...lines.map((l) => distToPolyline(vertex, l)));
        // A vertex far from every line is not meant to follow it; one near it but off by more than the tolerance is.
        if (d > tol.bordeM && d <= 1 && (!worst || d > worst.d)) worst = { d, at: vertex };
      }
      if (!worst) continue;
      found += 1;
      add('borde', 'media', 'Borde de pavimento fuera del deslinde', `Un borde de «${nameOf(pav, shape)}» queda a ${comma(worst.d)} m del deslinde o la línea de edificación (máximo ${comma(tol.bordeM)} m).`, worst.at);
    }
    if (found > 0) descuadra('borde', `${found} borde${found === 1 ? '' : 's'} sin calzar.`);
    else cumple('borde', `Los bordes calzan a menos de ${comma(tol.bordeM)} m.`);
  }

  // 5. Levels: NPT of architecture against the access grade of the pavement.
  const npt = arq.conditions.filter((c) => /\bnpt\b|nivel de piso terminado/.test(fold(c.name)) && cotaDe(c.name) !== null && arq.shapes.some((s) => s.condition_id === c.id));
  const rasante = pav.conditions.filter((c) => /rasante/.test(fold(c.name)) && cotaDe(c.name) !== null && pav.shapes.some((s) => s.condition_id === c.id));
  if (npt.length === 0 || rasante.length === 0) sinDatos('cotas', `${npt.length === 0 ? 'arquitectura no tiene una forma rotulada con la cota del NPT' : 'pavimentación no tiene una forma rotulada con la rasante del acceso'}.`);
  else {
    const dif = (cotaDe(npt[0].name) as number) - (cotaDe(rasante[0].name) as number);
    if (dif >= tol.nptMinM - 1e-9 && dif <= tol.nptMaxM + 1e-9) cumple('cotas', `NPT ${comma(dif)} m sobre la rasante.`);
    else {
      descuadra('cotas', `NPT ${comma(dif)} m sobre la rasante.`);
      const at = aM(arq.shapes.find((s) => s.condition_id === npt[0].id)?.points[0] ?? { x: 0.5, y: 0.5 });
      add('cotas', dif < 0 ? 'alta' : 'media', 'NPT fuera de rango contra la rasante', `El NPT está ${comma(dif)} m sobre la rasante del acceso; se espera entre ${comma(tol.nptMinM)} y ${comma(tol.nptMaxM)} m.`, at);
    }
  }
  return { arquitecturaId: hojaId, pavimentacionId: pav.page.id, alineada: input.alineada ?? true, reglas, hallazgos };
}

export type ResultadoCruces = { pares: ResultadoPar[]; hallazgos: Hallazgo[] };

/** Lo medido y las capas de un proyecto: el cruce de cada hoja de pavimentación con su arquitectura. */
export async function evaluarCruces(projectId: string, api: ApiClient, tolerancias?: Partial<Tolerancias>): Promise<ResultadoCruces> {
  const [pages, conditions] = await Promise.all([api.listPages(projectId), api.listConditions(projectId)]);
  const sheets = resolveSheets(pages.filter((p) => p.status === 'ready'), readCapasState(projectId));
  const pares: ResultadoPar[] = [];
  for (const sheet of sheets.values()) {
    if (sheet.discipline !== 'pavimentacion' || !sheet.baseId) continue;
    const base = sheets.get(sheet.baseId);
    const placement = placementOf(sheet, sheets);
    if (!base || !placement) continue;
    const [a, p] = await Promise.all([api.getTakeoff(base.page.id), api.getTakeoff(sheet.page.id)]);
    pares.push(
      crucePar({
        arquitectura: { page: a.page, shapes: a.shapes, conditions },
        pavimentacion: { page: p.page, shapes: p.shapes, conditions },
        transform: placement.transform,
        alineada: placement.aligned,
        projectId,
        tolerancias,
      }),
    );
  }
  return { pares, hallazgos: pares.flatMap((par) => par.hallazgos) };
}

/** Los hallazgos de inconsistencia entre arquitectura y pavimentación del proyecto, con la forma que usa la revisión. */
export async function cruces(projectId: string, api: ApiClient, tolerancias?: Partial<Tolerancias>): Promise<Hallazgo[]> {
  return (await evaluarCruces(projectId, api, tolerancias)).hallazgos;
}

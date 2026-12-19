/**
 * IFC4 writer for one lifted sheet (FE-20). Pure: it imports nothing from React, three or the API, and it never reads
 * the clock (the date comes in `meta`). The file is plain STEP text (ISO 10303-21), written by hand: no dependencies.
 *
 * Coordinates: IFC is right-handed with Z up, while the sheet has `y` going down. A plan point (x, y) becomes
 * (x, sheet depth - y), so the model looks the same from above as the sheet does. Units are meters.
 *
 * Nothing is invented: a solid without volume (flat) is left out, and a number that came from a default (the wall
 * thickness, the marker size) is drawn but not written as a quantity; the element says so in its property set.
 */
import type { Condition } from '../../api/types';
import type { BoxSolid, Lift, SlabSolid, Solid, SolidFlag, Vec2, WallSolid } from '../geometry';
import { solidVolume } from '../geometry';

export type IfcMeta = {
  projectName: string;
  sheetName: string;
  /** Stamp of the file and of the history of every element. Passed in so the output is reproducible. */
  date: Date;
  /** Partidas of the project: the name and the color of each element come from here. */
  conditions: Pick<Condition, 'id' | 'name' | 'color'>[];
  /** Optional stable ids; the names are used for the GUIDs of the spatial structure when they are missing. */
  projectId?: string;
  pageId?: string;
};

/** Where the elements are named when the sheet has no name. */
const DEFAULT_STOREY = 'Piso 1';

/** Notes written on an element whose geometry or quantities do not come fully from the measure. */
const FLAG_NOTES: Record<SolidFlag, string> = {
  default_thickness: 'Espesor supuesto de 0,15 m porque la partida no tiene espesor: no es una medida.',
  marker: 'Marcador de 0,4 m: la partida no tiene todas sus dimensiones, no es una pieza medida.',
  flat: 'Sin alto o espesor: no tiene volumen.',
  slope_ignored: 'La partida tiene pendiente: se dibuja a nivel y sus cantidades son las del plano.',
};

export type IfcKind = 'wall' | 'slab' | 'column' | 'door' | 'proxy';

const strip = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** How a count partida is classified, from its name: pilar or columna, puerta, anything else. */
export function countKind(name: string): 'column' | 'door' | 'proxy' {
  const clean = strip(name);
  if (/\b(pilar|columna)(es|s)?\b/.test(clean)) return 'column';
  if (/\bpuertas?\b/.test(clean)) return 'door';
  return 'proxy';
}

/** The IFC class of a solid. */
export function ifcKind(solid: Solid, conditionName: string): IfcKind {
  if (solid.kind === 'wall') return 'wall';
  if (solid.kind === 'slab') return 'slab';
  return countKind(conditionName);
}

/** A solid goes to the file when it has volume: a flat footprint cannot be extruded, and it is not invented. */
export function isExportable(solid: Solid): boolean {
  return solidVolume(solid) > 0;
}

/** How many solids of the lift the file will carry. */
export function exportableCount(lift: Lift): number {
  return lift.solids.filter(isExportable).length;
}

// ---- STEP text ----------------------------------------------------------------------------------------------------

/** A real with the decimal point STEP asks for ("10.", "4.8"), without float noise or exponent. */
function real(value: number): string {
  const text = value.toFixed(9).replace(/0+$/, '');
  return Number(text) === 0 ? '0.' : text;
}

const hex = (code: number, digits: number) => code.toString(16).toUpperCase().padStart(digits, '0');

/** A STEP string: ASCII only; the rest goes as \X2\ (BMP) or \X4\ escapes, `'` and `\` are doubled. */
function str(text: string): string {
  let out = '';
  let pending = '';
  const flush = () => {
    if (pending) out += `\\X2\\${pending}\\X0\\`;
    pending = '';
  };
  for (const char of text) {
    const code = char.codePointAt(0) as number;
    if (code >= 0x20 && code <= 0x7e) {
      flush();
      out += char === "'" ? "''" : char === '\\' ? '\\\\' : char;
    } else if (code <= 0xffff) {
      pending += hex(code, 4);
    } else {
      flush();
      out += `\\X4\\${hex(code, 8)}\\X0\\`;
    }
  }
  flush();
  return `'${out}'`;
}

const refs = (list: string[]) => `(${list.join(',')})`;

// ---- GUIDs ---------------------------------------------------------------------------------------------------------

const GUID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** 128 bits (as 16 bytes) from a text: cyrb128, four 32-bit lanes. Same text, same bytes, on every run. */
function hash128(text: string): number[] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i += 1) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const words = [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
  return words.flatMap((word) => [(word >>> 24) & 255, (word >>> 16) & 255, (word >>> 8) & 255, word & 255]);
}

/** Digits of `value` in base 64, `length` of them, most significant first. */
function base64Digits(value: number, length: number): string {
  let out = '';
  for (let i = length - 1; i >= 0; i -= 1) out += GUID_ALPHABET[Math.floor(value / 64 ** i) % 64];
  return out;
}

/** The 22-character IfcGloballyUniqueId of a key: the 128 bits packed 2 + 5 x 4 characters, as the IFC asks. */
export function ifcGuid(key: string): string {
  const bytes = hash128(key);
  let out = base64Digits(bytes[0], 2);
  for (let i = 1; i < 16; i += 3) out += base64Digits((bytes[i] << 16) + (bytes[i + 1] << 8) + bytes[i + 2], 4);
  return out;
}

// ---- Builder -------------------------------------------------------------------------------------------------------

class Step {
  private lines: string[] = [];

  /** Adds an entity and returns its reference (`#12`). */
  add(body: string): string {
    this.lines.push(`#${this.lines.length + 1}=${body};`);
    return `#${this.lines.length}`;
  }

  text(): string {
    return this.lines.join('\n');
  }
}

/** Cartesian point, 2D or 3D. */
const point = (step: Step, ...coords: number[]) => step.add(`IFCCARTESIANPOINT(${refs(coords.map(real))})`);
const direction = (step: Step, ...ratios: number[]) => step.add(`IFCDIRECTION(${refs(ratios.map(real))})`);

type Placement3D = { origin?: [number, number, number]; refDirection?: [number, number, number] };

function axis3D(step: Step, { origin = [0, 0, 0], refDirection }: Placement3D = {}): string {
  const location = point(step, ...origin);
  // IFC asks for both directions or for none.
  const directions = refDirection ? `${direction(step, 0, 0, 1)},${direction(step, ...refDirection)}` : '$,$';
  return step.add(`IFCAXIS2PLACEMENT3D(${location},${directions})`);
}

/** Properties and quantities are listed as [name, value] pairs. */
type Quantity = ['length' | 'area' | 'volume', string, number];

function quantitySets(solid: Solid, kind: IfcKind): { name: string; quantities: Quantity[] } {
  const hasDefault = solid.flags.includes('default_thickness');
  const isMarker = solid.flags.includes('marker');
  if (solid.kind === 'wall') {
    const quantities: Quantity[] = [
      ['length', 'Length', solid.length],
      ['length', 'Height', solid.height],
      ['area', 'GrossSideArea', solid.length * solid.height],
    ];
    if (!hasDefault) {
      const volume = solidVolume(solid);
      quantities.splice(1, 0, ['length', 'Width', solid.thickness]);
      quantities.push(['area', 'GrossFootprintArea', solid.length * solid.thickness], ['volume', 'GrossVolume', volume], ['volume', 'NetVolume', volume]);
    }
    return { name: 'Qto_WallBaseQuantities', quantities };
  }
  if (solid.kind === 'slab') {
    const outline = polygonArea(solid.outline);
    const quantities: Quantity[] = [
      ['length', 'Depth', solid.thickness],
      ['length', 'Perimeter', perimeter(solid.outline)],
      ['area', 'GrossArea', outline],
      ['area', 'NetArea', solid.area],
      ['volume', 'GrossVolume', outline * solid.thickness],
      ['volume', 'NetVolume', solidVolume(solid)],
    ];
    return { name: 'Qto_SlabBaseQuantities', quantities };
  }
  if (isMarker) return { name: 'BaseQuantities', quantities: [] };
  const volume = solidVolume(solid);
  if (kind === 'door') {
    return {
      name: 'Qto_DoorBaseQuantities',
      quantities: [
        ['length', 'Width', solid.width],
        ['length', 'Height', solid.height],
        ['area', 'Area', solid.width * solid.height],
      ],
    };
  }
  if (kind === 'column') {
    return {
      name: 'Qto_ColumnBaseQuantities',
      quantities: [
        ['length', 'Length', solid.height],
        ['area', 'CrossSectionArea', solid.width * solid.depth],
        ['volume', 'GrossVolume', volume],
        ['volume', 'NetVolume', volume],
      ],
    };
  }
  return {
    name: 'BaseQuantities',
    quantities: [
      ['length', 'Width', solid.width],
      ['length', 'Depth', solid.depth],
      ['length', 'Height', solid.height],
      ['area', 'GrossFootprintArea', solid.width * solid.depth],
      ['volume', 'GrossVolume', volume],
      ['volume', 'NetVolume', volume],
    ],
  };
}

function polygonArea(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function perimeter(ring: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}

/** "#RRGGBB" as 0..1 channels; a color that does not parse becomes mid gray. */
function rgb(color: string): [number, number, number] {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return [0.5, 0.5, 0.5];
  const value = parseInt(match[1], 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

const isoSeconds = (date: Date) => date.toISOString().slice(0, 19);

/** Builds the IFC4 file of one lifted sheet. */
export function buildIfc(lift: Lift, meta: IfcMeta): string {
  const step = new Step();
  const conditions = new Map(meta.conditions.map((condition) => [condition.id, condition]));
  const depth = lift.sheet?.depth ?? 0;
  const storeyName = meta.sheetName.trim() || DEFAULT_STOREY;
  const projectKey = meta.projectId ?? `project:${meta.projectName}`;
  const sheetKey = `${projectKey}|${meta.pageId ?? storeyName}`;
  const stamp = Math.floor(meta.date.getTime() / 1000);

  // People, application and history. IFC4 does not ask for them, but the viewers expect an owner history.
  const person = step.add("IFCPERSON($,$,'GravelWorks',$,$,$,$,$)");
  const organization = step.add("IFCORGANIZATION($,'GravelWorks',$,$,$)");
  const personAndOrganization = step.add(`IFCPERSONANDORGANIZATION(${person},${organization},$)`);
  const application = step.add(`IFCAPPLICATION(${organization},'1.0','GravelWorks','GravelWorks IFC')`);
  const owner = step.add(`IFCOWNERHISTORY(${personAndOrganization},${application},$,.ADDED.,${stamp},${personAndOrganization},${application},${stamp})`);
  const root = (key: string) => `${str(ifcGuid(key))},${owner}`;

  // Units: meters, square meters, cubic meters, radians.
  const units = step.add(
    `IFCUNITASSIGNMENT(${refs([
      step.add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'),
      step.add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'),
      step.add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'),
      step.add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)'),
    ])})`,
  );

  const worldAxis = axis3D(step);
  const context = step.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${worldAxis},$)`);
  const up = direction(step, 0, 0, 1);
  const body = step.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${context},$,.MODEL_VIEW.,$)`);

  // Spatial structure: project > site > building > storey, each placed at the origin of the one above.
  const project = step.add(`IFCPROJECT(${root(`${projectKey}:project`)},${str(meta.projectName)},$,$,$,$,${refs([context])},${units})`);
  const sitePlacement = step.add(`IFCLOCALPLACEMENT($,${axis3D(step)})`);
  const site = step.add(`IFCSITE(${root(`${projectKey}:site`)},'Sitio',$,$,${sitePlacement},$,$,.ELEMENT.,$,$,$,$,$)`);
  const buildingPlacement = step.add(`IFCLOCALPLACEMENT(${sitePlacement},${axis3D(step)})`);
  const building = step.add(`IFCBUILDING(${root(`${projectKey}:building`)},${str(meta.projectName)},$,$,${buildingPlacement},$,$,.ELEMENT.,$,$,$)`);
  const storeyPlacement = step.add(`IFCLOCALPLACEMENT(${buildingPlacement},${axis3D(step)})`);
  const storey = step.add(`IFCBUILDINGSTOREY(${root(`${sheetKey}:storey`)},${str(storeyName)},$,$,${storeyPlacement},$,$,.ELEMENT.,0.)`);
  step.add(`IFCRELAGGREGATES(${root(`${projectKey}:project-site`)},$,$,${project},${refs([site])})`);
  step.add(`IFCRELAGGREGATES(${root(`${projectKey}:site-building`)},$,$,${site},${refs([building])})`);
  step.add(`IFCRELAGGREGATES(${root(`${sheetKey}:building-storey`)},$,$,${building},${refs([storey])})`);

  // One surface style per partida, shared by every element of it.
  const styles = new Map<string, string>();
  const styleOf = (condition: Pick<Condition, 'id' | 'name' | 'color'> | undefined) => {
    const key = condition?.id ?? '';
    const found = styles.get(key);
    if (found) return found;
    const [r, g, b] = rgb(condition?.color ?? '');
    const colour = step.add(`IFCCOLOURRGB($,${real(r)},${real(g)},${real(b)})`);
    const rendering = step.add(`IFCSURFACESTYLERENDERING(${colour},0.,$,$,$,$,$,$,.NOTDEFINED.)`);
    const style = step.add(`IFCSURFACESTYLE(${str(condition?.name ?? 'Sin partida')},.BOTH.,${refs([rendering])})`);
    styles.set(key, style);
    return style;
  };

  const rect = (xDim: number, yDim: number, centerX: number) =>
    step.add(
      `IFCRECTANGLEPROFILEDEF(.AREA.,$,${step.add(`IFCAXIS2PLACEMENT2D(${point(step, centerX, 0)},$)`)},${real(xDim)},${real(yDim)})`,
    );

  const closedRing = (ring: Vec2[]) => {
    const points = ring.map((p) => point(step, p.x, depth - p.y));
    const first = ring[0];
    const last = ring[ring.length - 1];
    return step.add(`IFCPOLYLINE(${refs(first.x === last.x && first.y === last.y ? points : [...points, points[0]])})`);
  };

  const extrude = (profile: string, height: number) =>
    step.add(`IFCEXTRUDEDAREASOLID(${profile},${worldAxis},${up},${real(height)})`);

  const solidOfWall = (wall: WallSolid) => {
    const dx = wall.b.x - wall.a.x;
    const dy = -(wall.b.y - wall.a.y);
    const placement = step.add(
      `IFCLOCALPLACEMENT(${storeyPlacement},${axis3D(step, { origin: [wall.a.x, depth - wall.a.y, wall.base], refDirection: [dx / wall.length, dy / wall.length, 0] })})`,
    );
    return { placement, item: extrude(rect(wall.length, wall.thickness, wall.length / 2), wall.height) };
  };

  const solidOfSlab = (slab: SlabSolid) => {
    const holes = slab.holes.filter((ring) => ring.length >= 3).map(closedRing);
    const outer = closedRing(slab.outline);
    const profile = holes.length
      ? step.add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${outer},${refs(holes)})`)
      : step.add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${outer})`);
    const placement = step.add(`IFCLOCALPLACEMENT(${storeyPlacement},${axis3D(step, { origin: [0, 0, slab.base] })})`);
    return { placement, item: extrude(profile, slab.thickness) };
  };

  const solidOfBox = (box: BoxSolid) => {
    const placement = step.add(
      `IFCLOCALPLACEMENT(${storeyPlacement},${axis3D(step, { origin: [box.center.x, depth - box.center.y, box.base] })})`,
    );
    return { placement, item: extrude(rect(box.width, box.depth, 0), box.height) };
  };

  const elements: string[] = [];
  for (const solid of lift.solids) {
    if (!isExportable(solid)) continue;
    const condition = conditions.get(solid.conditionId);
    const name = condition?.name ?? 'Sin partida';
    const kind = ifcKind(solid, name);
    const { placement, item } = solid.kind === 'wall' ? solidOfWall(solid) : solid.kind === 'slab' ? solidOfSlab(solid) : solidOfBox(solid);
    step.add(`IFCSTYLEDITEM(${item},${refs([styleOf(condition)])},$)`);
    const representation = step.add(
      `IFCPRODUCTDEFINITIONSHAPE($,$,${refs([step.add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',${refs([item])})`)])})`,
    );

    const head = `${root(`element:${solid.id}`)},${str(name)},$,$,${placement},${representation},${str(solid.id)}`;
    let element: string;
    if (kind === 'wall') element = step.add(`IFCWALL(${head},.STANDARD.)`);
    else if (kind === 'slab') element = step.add(`IFCSLAB(${head},${/radier/.test(strip(name)) ? '.BASESLAB.' : '.FLOOR.'})`);
    else if (kind === 'column') element = step.add(`IFCCOLUMN(${head},.COLUMN.)`);
    else if (kind === 'door') {
      const box = solid as BoxSolid;
      // A marker has no real size: the overall dimensions stay empty rather than carry the 0,4 m of the marker.
      const overall = box.flags.includes('marker') ? '$,$' : `${real(box.height)},${real(box.width)}`;
      element = step.add(`IFCDOOR(${head},${overall},.DOOR.,.NOTDEFINED.,$)`);
    } else element = step.add(`IFCBUILDINGELEMENTPROXY(${head},.NOTDEFINED.)`);
    elements.push(element);

    // Property set "GravelWorks": the partida, its color and, when there is one, what is not a measure.
    const label = (property: string, value: string, type = 'IFCLABEL') => step.add(`IFCPROPERTYSINGLEVALUE(${str(property)},$,${type}(${str(value)}),$)`);
    const properties = [label('Partida', name), label('Color', condition?.color ?? ''), label('Medicion', solid.shapeId, 'IFCIDENTIFIER')];
    if (solid.flags.length > 0) properties.push(label('Observacion', solid.flags.map((flag) => FLAG_NOTES[flag]).join(' ')));
    const pset = step.add(`IFCPROPERTYSET(${root(`pset:${solid.id}`)},'GravelWorks',$,${refs(properties)})`);
    step.add(`IFCRELDEFINESBYPROPERTIES(${root(`rel-pset:${solid.id}`)},$,$,${refs([element])},${pset})`);

    // Quantities, as the IFC base quantity sets of the class. A value that came from a default is not written.
    const { name: qtoName, quantities } = quantitySets(solid, kind);
    if (quantities.length > 0) {
      const made = quantities.map(([type, quantityName, value]) => {
        const entity = type === 'length' ? 'IFCQUANTITYLENGTH' : type === 'area' ? 'IFCQUANTITYAREA' : 'IFCQUANTITYVOLUME';
        return step.add(`${entity}(${str(quantityName)},$,$,${real(value)},$)`);
      });
      const qto = step.add(`IFCELEMENTQUANTITY(${root(`qto:${solid.id}`)},${str(qtoName)},$,$,${refs(made)})`);
      step.add(`IFCRELDEFINESBYPROPERTIES(${root(`rel-qto:${solid.id}`)},$,$,${refs([element])},${qto})`);
    }
  }
  if (elements.length > 0) step.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${root(`${sheetKey}:contains`)},$,$,${refs(elements)},${storey})`);

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('Modelo de cantidades de GravelWorks'),'2;1');",
    `FILE_NAME(${str(`${meta.projectName} - ${storeyName}.ifc`)},${str(isoSeconds(meta.date))},('GravelWorks'),('GravelWorks'),'GravelWorks IFC','GravelWorks','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
  ];
  return `${header.join('\n')}\n${step.text()}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

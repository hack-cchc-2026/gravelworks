import type { ItemRow } from '../itemizado/rows';
import type { Apu, ApuLineType } from './apu';

/**
 * Reference APUs: a short list of examples by kind of partida, to start from instead of an empty APU, and the sample
 * APUs for the simulated "Edificio Las Araucarias" project. Every amount here is an invented, round example. None of it
 * is a market price, a rendimiento or a unit cost of a real work: a person must adjust it before it is used.
 */
export const REFERENCE_ORIGIN = 'Referencia: edificio habitacional, ejemplo';

type ExampleLine = [type: ApuLineType, description: string, unit: string, amount: number, price: number];

export type Reference = {
  id: string;
  title: string;
  /** Unit of the partida the reference is for ("M3", "SM", "EA"). */
  uom: string;
  lines: ExampleLine[];
};

const REFERENCE_LIST: Reference[] = [
  {
    id: 'muro',
    title: 'Muro de hormigón',
    uom: 'M3',
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 100000],
      ['material', 'Acero de refuerzo', 'kg', 80, 1000],
      ['material', 'Moldaje', 'm²', 10, 8000],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 14, 5000],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10000],
      ['equipment', 'Vibrador y herramientas menores', 'global', 1, 3000],
    ],
  },
  {
    id: 'losa',
    title: 'Losa de hormigón',
    uom: 'M3',
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 100000],
      ['material', 'Acero de refuerzo', 'kg', 70, 1000],
      ['material', 'Moldaje', 'm²', 7, 8000],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 12, 5000],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10000],
    ],
  },
  {
    id: 'pilar',
    title: 'Pilar de hormigón',
    uom: 'M3',
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 100000],
      ['material', 'Acero de refuerzo', 'kg', 150, 1000],
      ['material', 'Moldaje', 'm²', 13, 8000],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 20, 5000],
    ],
  },
  {
    id: 'radier',
    title: 'Radier de hormigón',
    uom: 'M3',
    lines: [
      ['material', 'Hormigón H20 premezclado', 'm³', 1.05, 90000],
      ['material', 'Malla electrosoldada', 'm²', 10, 3000],
      ['labor', 'Cuadrilla de colocación y terminación', 'HH', 6, 5000],
      ['equipment', 'Regla vibradora', 'día', 0.5, 20000],
    ],
  },
  {
    id: 'tabique',
    title: 'Tabique de yeso-cartón',
    uom: 'SM',
    lines: [
      ['material', 'Placa de yeso-cartón', 'm²', 1, 5000],
      ['material', 'Perfiles de acero galvanizado', 'm', 2, 2000],
      ['labor', 'Instalación de tabique', 'HH', 0.8, 5000],
      ['subcontract', 'Pintura', 'm²', 1, 3000],
    ],
  },
  {
    id: 'puerta',
    title: 'Puerta con marco',
    uom: 'EA',
    lines: [
      ['material', 'Puerta con marco', 'un', 1, 60000],
      ['material', 'Cerradura', 'un', 1, 15000],
      ['labor', 'Instalación', 'HH', 3, 5000],
    ],
  },
  {
    id: 'artefacto',
    title: 'Artefacto sanitario',
    uom: 'EA',
    lines: [
      ['material', 'Artefacto sanitario', 'un', 1, 80000],
      ['subcontract', 'Instalación sanitaria', 'un', 1, 25000],
    ],
  },
];

/** The references that fit a row with this unit. */
export function referencesFor(uom: string): Reference[] {
  return REFERENCE_LIST.filter((reference) => reference.uom === uom);
}

/** A reference as an APU of its own: new line ids and its origin written down. It is never applied by itself. */
export function apuFromReference(reference: Reference, makeId: () => string): Apu {
  return {
    origin: REFERENCE_ORIGIN,
    lines: reference.lines.map(([type, description, unit, amount, price]) => ({ id: makeId(), type, description, unit, yield: amount, price })),
  };
}

/** Which reference the sample building uses for each of its partidas, by condition name and quantity. */
const SAMPLE_BINDINGS: { condition: RegExp; qkey: string; reference: string }[] = [
  { condition: /^Muro de hormigón/, qkey: 'volume.M3', reference: 'muro' },
  { condition: /^Losa/, qkey: 'volume.M3', reference: 'losa' },
  { condition: /^Pilar/, qkey: 'volume.M3', reference: 'pilar' },
  { condition: /^Radier/, qkey: 'volume.M3', reference: 'radier' },
  { condition: /^Tabique/, qkey: 'surfaceAreaBothSides.SM', reference: 'tabique' },
  { condition: /^Puertas/, qkey: 'count.EA', reference: 'puerta' },
  { condition: /^Artefactos/, qkey: 'count.EA', reference: 'artefacto' },
];

/**
 * The sample APUs that fit rows of this project, by condition name and quantity. Each resource is on one quantity
 * only, so nothing is counted twice. A row that already has an APU keeps it. Rows that match nothing are left out.
 */
export function buildExampleApus(rows: readonly ItemRow[], existing: Readonly<Record<string, Apu>>, makeId: () => string): Record<string, Apu> {
  const found: Record<string, Apu> = {};
  for (const binding of SAMPLE_BINDINGS) {
    const row = rows.find((candidate) => candidate.qkey === binding.qkey && binding.condition.test(candidate.name));
    const reference = REFERENCE_LIST.find((candidate) => candidate.id === binding.reference);
    if (!row || !reference || existing[row.key]) continue;
    found[row.key] = apuFromReference(reference, makeId);
  }
  return found;
}

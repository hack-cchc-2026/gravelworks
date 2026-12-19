import type { ItemRow } from '../itemizado/rows';
import type { Apu, ApuLineType } from './apu';

/**
 * Sample APUs for the simulated "Edificio Los Aromos" project, to try the screen without typing every line.
 * Every amount here is an invented, round example. None of it is a market price, a rendimiento or a unit cost
 * of a real work: do not use it outside the demo.
 */
type ExampleLine = [type: ApuLineType, description: string, unit: string, amount: number, price: number];

type ExampleApu = {
  /** Condition name of the sample building. */
  condition: RegExp;
  /** `qkey` of the quantity the APU prices. Each resource is on one quantity only, so nothing is counted twice. */
  qkey: string;
  lines: ExampleLine[];
};

const EXAMPLES: ExampleApu[] = [
  {
    condition: /^Muro de hormigón/,
    qkey: 'volume.M3',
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
    condition: /^Losa/,
    qkey: 'volume.M3',
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 100000],
      ['material', 'Acero de refuerzo', 'kg', 70, 1000],
      ['material', 'Moldaje', 'm²', 7, 8000],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 12, 5000],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10000],
    ],
  },
  {
    condition: /^Pilar/,
    qkey: 'volume.M3',
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 100000],
      ['material', 'Acero de refuerzo', 'kg', 150, 1000],
      ['material', 'Moldaje', 'm²', 13, 8000],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 20, 5000],
    ],
  },
  {
    condition: /^Radier/,
    qkey: 'volume.M3',
    lines: [
      ['material', 'Hormigón H20 premezclado', 'm³', 1.05, 90000],
      ['material', 'Malla electrosoldada', 'm²', 10, 3000],
      ['labor', 'Cuadrilla de colocación y terminación', 'HH', 6, 5000],
      ['equipment', 'Regla vibradora', 'día', 0.5, 20000],
    ],
  },
  {
    condition: /^Tabique/,
    qkey: 'surfaceAreaBothSides.SM',
    lines: [
      ['material', 'Placa de yeso-cartón', 'm²', 1, 5000],
      ['material', 'Perfiles de acero galvanizado', 'm', 2, 2000],
      ['labor', 'Instalación de tabique', 'HH', 0.8, 5000],
      ['subcontract', 'Pintura', 'm²', 1, 3000],
    ],
  },
  {
    condition: /^Puertas/,
    qkey: 'count.EA',
    lines: [
      ['material', 'Puerta con marco', 'un', 1, 60000],
      ['material', 'Cerradura', 'un', 1, 15000],
      ['labor', 'Instalación', 'HH', 3, 5000],
    ],
  },
  {
    condition: /^Artefactos/,
    qkey: 'count.EA',
    lines: [
      ['material', 'Artefacto sanitario', 'un', 1, 80000],
      ['subcontract', 'Instalación sanitaria', 'un', 1, 25000],
    ],
  },
];

/**
 * The sample APUs that fit rows of this project, by condition name and quantity. A row that already has an APU
 * keeps it. Rows that do not match anything are left out.
 */
export function buildExampleApus(rows: readonly ItemRow[], existing: Readonly<Record<string, Apu>>, makeId: () => string): Record<string, Apu> {
  const found: Record<string, Apu> = {};
  for (const example of EXAMPLES) {
    const row = rows.find((candidate) => candidate.qkey === example.qkey && example.condition.test(candidate.name));
    if (!row || existing[row.key]) continue;
    found[row.key] = {
      lines: example.lines.map(([type, description, unit, amount, price]) => ({ id: makeId(), type, description, unit, yield: amount, price })),
    };
  }
  return found;
}

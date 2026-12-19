import type { ApuLine, ApuLineType } from '../presupuesto/apu';

/**
 * Base of finished works to compare a project with. EVERY work here is an invented example: no name, figure, rendimiento
 * or price comes from a real project, a spreadsheet or a study. They are plausible so the comparison can be seen
 * working; a person must replace them with the firm's own history before trusting any number.
 *
 * The works are built from a few invented partida templates (priced in pesos of `REFERENCE_UF`) with a variation per
 * work: its UF of the day, a regional factor and a multiplier of rendimientos and prices. Everything is computed once
 * when the module loads and is deterministic.
 */
export const SAMPLE_LABEL = 'Datos de ejemplo';

export type ProjectType = 'vivienda-social' | 'edificio-habitacional' | 'oficinas' | 'colegio';

export const PROJECT_TYPES: readonly ProjectType[] = ['vivienda-social', 'edificio-habitacional', 'oficinas', 'colegio'];

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  'vivienda-social': 'Vivienda social',
  'edificio-habitacional': 'Edificio habitacional',
  oficinas: 'Oficinas',
  colegio: 'Colegio',
};

export const REGIONS = [
  'Arica y Parinacota',
  'Tarapacá',
  'Antofagasta',
  'Atacama',
  'Coquimbo',
  'Valparaíso',
  'Metropolitana',
  "O'Higgins",
  'Maule',
  'Ñuble',
  'Biobío',
  'La Araucanía',
  'Los Ríos',
  'Los Lagos',
  'Aysén',
  'Magallanes',
] as const;

export type Region = (typeof REGIONS)[number];

/** A line of an APU of a past work: the price is in pesos of the day the budget closed. */
export type BaseLine = Omit<ApuLine, 'id'>;

export type BasePartida = {
  name: string;
  /** Code of the unit as the itemizado writes it: "M3", "SM", "EA". */
  uom: string;
  lines: BaseLine[];
};

export type BaseProject = {
  /** "O1": short label used to cite the work next to a number. */
  code: string;
  id: string;
  name: string;
  type: ProjectType;
  region: Region;
  areaM2: number;
  floors: number;
  /** Year the budget closed, 2022 to 2026. */
  closeYear: number;
  /** Value of the UF on that date, in pesos. An example value, not the official one. */
  uf: number;
  months: number;
  /** Gastos generales and utilidades as a percentage of the direct cost (and, for utilidades, of the gastos generales). */
  ggPercent: number;
  utilidadesPercent: number;
  /** Net total of the budget, in UF of that date. */
  netoUf: number;
  partidas: BasePartida[];
};

/** UF the templates are priced with, and the default value of "today" in the app. An example value. */
export const REFERENCE_UF = 40800;

type Line = [type: ApuLineType, description: string, unit: string, amount: number, price: number];

type Template = { id: string; uom: string; names: string[]; lines: Line[] };

const TEMPLATES: Template[] = [
  {
    id: 'muro',
    uom: 'M3',
    names: ['Muro de hormigón armado', 'Muro exterior de hormigón armado', 'Muro perimetral de hormigón armado'],
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 104000],
      ['material', 'Acero de refuerzo A630-420H', 'kg', 85, 1050],
      ['material', 'Moldaje de muro', 'm²', 10, 8200],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 14, 5200],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10500],
      ['equipment', 'Vibrador y herramientas menores', 'global', 1, 3200],
      ['subcontract', 'Ensayos de laboratorio de hormigón', 'm³', 1, 4000],
    ],
  },
  {
    id: 'losa',
    uom: 'M3',
    names: ['Losa de hormigón armado', 'Losa de entrepiso de hormigón armado'],
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 104000],
      ['material', 'Acero de refuerzo A630-420H', 'kg', 75, 1050],
      ['material', 'Moldaje de losa', 'm²', 7, 8200],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 12, 5200],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10500],
      ['subcontract', 'Ensayos de laboratorio de hormigón', 'm³', 1, 4000],
    ],
  },
  {
    id: 'pilar',
    uom: 'M3',
    names: ['Pilar de hormigón armado', 'Pilares de hormigón armado'],
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 104000],
      ['material', 'Acero de refuerzo A630-420H', 'kg', 150, 1050],
      ['material', 'Moldaje de pilar', 'm²', 13, 8200],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 20, 5200],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10500],
    ],
  },
  {
    id: 'viga',
    uom: 'M3',
    names: ['Viga de hormigón armado', 'Vigas de hormigón armado'],
    lines: [
      ['material', 'Hormigón H25 premezclado', 'm³', 1.05, 104000],
      ['material', 'Acero de refuerzo A630-420H', 'kg', 130, 1050],
      ['material', 'Moldaje de viga', 'm²', 9, 8200],
      ['labor', 'Cuadrilla de enfierradura, moldaje y hormigonado', 'HH', 18, 5200],
      ['equipment', 'Bomba de hormigón', 'm³', 1, 10500],
    ],
  },
  {
    id: 'radier',
    uom: 'M3',
    names: ['Radier de hormigón', 'Radier de hormigón con malla'],
    lines: [
      ['material', 'Hormigón H20 premezclado', 'm³', 1.05, 94000],
      ['material', 'Malla electrosoldada', 'm²', 10, 3100],
      ['labor', 'Cuadrilla de colocación y terminación', 'HH', 6, 5200],
      ['equipment', 'Regla vibradora', 'día', 0.5, 21000],
      ['subcontract', 'Corte de juntas', 'm', 12, 900],
    ],
  },
  {
    id: 'tabique',
    uom: 'SM',
    names: ['Tabique de yeso-cartón', 'Tabiques interiores de yeso-cartón'],
    lines: [
      ['material', 'Plancha de yeso-cartón', 'm²', 2.1, 2800],
      ['material', 'Perfiles de acero galvanizado', 'm', 2.3, 1250],
      ['material', 'Aislante de lana mineral', 'm²', 1, 2400],
      ['material', 'Tornillos y masilla', 'global', 1, 1100],
      ['labor', 'Instalación de tabique', 'HH', 0.75, 5200],
      ['subcontract', 'Pintura de ambas caras', 'm²', 2, 2600],
    ],
  },
  {
    id: 'puerta',
    uom: 'EA',
    names: ['Puerta con marco', 'Puertas interiores con marco'],
    lines: [
      ['material', 'Puerta de MDF con marco', 'un', 1, 62000],
      ['material', 'Cerradura', 'un', 1, 16500],
      ['material', 'Bisagras y accesorios', 'global', 1, 3500],
      ['labor', 'Instalación', 'HH', 3, 5200],
    ],
  },
  {
    id: 'ventana',
    uom: 'EA',
    names: ['Ventana de aluminio con vidrio', 'Ventanas de aluminio'],
    lines: [
      ['material', 'Ventana de aluminio con termopanel', 'un', 1, 128000],
      ['material', 'Sellos y espuma', 'global', 1, 4200],
      ['labor', 'Instalación', 'HH', 3.5, 5200],
      ['equipment', 'Andamio y herramientas', 'global', 1, 3000],
    ],
  },
  {
    id: 'artefacto',
    uom: 'EA',
    names: ['Artefacto sanitario', 'Artefactos sanitarios con grifería'],
    lines: [
      ['material', 'Artefacto sanitario (WC, lavamanos o tina)', 'un', 1, 86000],
      ['material', 'Grifería', 'un', 1, 32000],
      ['subcontract', 'Instalación sanitaria', 'un', 1, 27000],
    ],
  },
];

/** [template, name variant, multiplier of the rendimientos, multiplier of the prices]. */
type Pick = [template: string, variant: number, yieldFactor: number, priceFactor: number];

type Spec = {
  code: string;
  name: string;
  type: ProjectType;
  region: Region;
  areaM2: number;
  floors: number;
  closeYear: number;
  uf: number;
  months: number;
  ggPercent: number;
  utilidadesPercent: number;
  /** Net cost per built m², in UF of that date. */
  ufPerM2: number;
  /** How much dearer or cheaper the region is than Santiago. */
  regionFactor: number;
  picks: Pick[];
};

/** Every template, with the name variant shifted per work so the names are not all the same. */
const ALL_PICKS = (shift: number, factors: number[]): Pick[] =>
  TEMPLATES.map((template, index) => [template.id, index + shift, factors[index * 2] ?? 1, factors[index * 2 + 1] ?? 1]);

const SPECS: Spec[] = [
  {
    code: 'O1',
    name: 'Edificio habitacional 8 pisos, Santiago',
    type: 'edificio-habitacional',
    region: 'Metropolitana',
    areaM2: 7800,
    floors: 8,
    closeYear: 2025,
    uf: 39400,
    months: 22,
    ggPercent: 14.5,
    utilidadesPercent: 9,
    ufPerM2: 26.5,
    regionFactor: 1,
    picks: ALL_PICKS(0, [1.02, 1.0, 0.98, 1.03, 1.0, 0.99, 1.04, 1.01, 0.97, 1.0, 1.0, 1.02, 1.03, 0.98, 1.0, 1.0, 0.99, 1.05]),
  },
  {
    code: 'O2',
    name: 'Edificio habitacional 12 pisos, Concepción',
    type: 'edificio-habitacional',
    region: 'Biobío',
    areaM2: 11200,
    floors: 12,
    closeYear: 2023,
    uf: 36300,
    months: 28,
    ggPercent: 15,
    utilidadesPercent: 8.5,
    ufPerM2: 24.8,
    regionFactor: 0.97,
    picks: ALL_PICKS(1, [0.96, 1.02, 1.0, 0.97, 1.05, 1.01, 0.98, 1.0, 1.02, 1.03, 0.99, 1.0, 1.0, 1.04, 1.06, 0.98, 1.0, 1.0]),
  },
  {
    code: 'O3',
    name: 'Edificio habitacional 5 pisos, Valparaíso',
    type: 'edificio-habitacional',
    region: 'Valparaíso',
    areaM2: 3900,
    floors: 5,
    closeYear: 2024,
    uf: 37800,
    months: 16,
    ggPercent: 13.5,
    utilidadesPercent: 10,
    ufPerM2: 25.4,
    regionFactor: 0.98,
    picks: ALL_PICKS(2, [1.05, 0.99, 1.02, 1.0, 0.98, 1.03, 1.0, 1.0, 1.04, 0.97, 1.01, 1.02, 0.96, 1.0, 1.03, 1.01, 1.0, 0.99]),
  },
  {
    code: 'O4',
    name: 'Conjunto de vivienda social, 60 casas, Iquique',
    type: 'vivienda-social',
    region: 'Tarapacá',
    areaM2: 3300,
    floors: 2,
    closeYear: 2022,
    uf: 33100,
    months: 14,
    ggPercent: 12,
    utilidadesPercent: 7,
    ufPerM2: 14.2,
    regionFactor: 1.08,
    // A low-rise social housing project: no beams, no aluminium windows.
    picks: ALL_PICKS(3, [1.0, 0.97, 1.03, 1.0, 1.0, 1.0, 1.0, 1.0, 0.95, 1.02, 1.04, 0.96, 1.02, 1.0, 1.0, 1.0, 1.01, 0.98]).filter(
      ([id]) => id !== 'viga' && id !== 'ventana' && id !== 'pilar',
    ),
  },
  {
    code: 'O5',
    name: 'Edificio de vivienda social 4 pisos, Temuco',
    type: 'vivienda-social',
    region: 'La Araucanía',
    areaM2: 4600,
    floors: 4,
    closeYear: 2025,
    uf: 39100,
    months: 15,
    ggPercent: 12.5,
    utilidadesPercent: 8,
    ufPerM2: 15.6,
    regionFactor: 0.96,
    picks: ALL_PICKS(4, [0.99, 1.0, 1.01, 0.98, 1.0, 1.0, 1.0, 1.03, 1.02, 1.0, 0.97, 1.01, 1.0, 1.0, 1.05, 0.99, 1.0, 1.0]).filter(([id]) => id !== 'viga'),
  },
  {
    code: 'O6',
    name: 'Edificio de oficinas 10 pisos, Las Condes',
    type: 'oficinas',
    region: 'Metropolitana',
    areaM2: 9500,
    floors: 10,
    closeYear: 2026,
    uf: 39900,
    months: 24,
    ggPercent: 16,
    utilidadesPercent: 11,
    ufPerM2: 31,
    regionFactor: 1.03,
    picks: ALL_PICKS(5, [1.04, 1.0, 1.0, 1.02, 1.03, 1.0, 0.99, 1.02, 1.0, 1.04, 1.02, 1.0, 1.05, 1.03, 1.0, 1.0, 0.98, 1.0]).filter(([id]) => id !== 'artefacto'),
  },
  {
    code: 'O7',
    name: 'Colegio básico 3 pisos, Rancagua',
    type: 'colegio',
    region: "O'Higgins",
    areaM2: 4200,
    floors: 3,
    closeYear: 2023,
    uf: 36500,
    months: 13,
    ggPercent: 13,
    utilidadesPercent: 9,
    ufPerM2: 23,
    regionFactor: 0.97,
    picks: ALL_PICKS(6, [1.0, 0.98, 0.98, 1.0, 1.02, 0.99, 1.0, 1.0, 1.0, 1.01, 0.96, 1.0, 1.0, 1.0, 1.0, 0.97, 1.03, 1.0]).filter(([id]) => id !== 'viga'),
  },
  {
    code: 'O8',
    name: 'Edificio habitacional 14 pisos, Santiago',
    type: 'edificio-habitacional',
    region: 'Metropolitana',
    areaM2: 13500,
    floors: 14,
    closeYear: 2022,
    uf: 33600,
    months: 30,
    ggPercent: 15.5,
    utilidadesPercent: 9.5,
    ufPerM2: 27.2,
    regionFactor: 1,
    picks: ALL_PICKS(7, [0.97, 1.03, 1.02, 0.99, 1.0, 1.0, 1.01, 1.02, 0.99, 1.0, 1.03, 0.97, 1.0, 1.0, 0.98, 1.02, 1.0, 1.0]),
  },
];

function build(spec: Spec): BaseProject {
  const partidas: BasePartida[] = spec.picks.map(([templateId, variant, yieldFactor, priceFactor]) => {
    const template = TEMPLATES.find((candidate) => candidate.id === templateId);
    if (!template) throw new Error(`Unknown template ${templateId}`);
    const scale = (spec.uf / REFERENCE_UF) * spec.regionFactor * priceFactor;
    return {
      name: template.names[variant % template.names.length],
      uom: template.uom,
      lines: template.lines.map(([type, description, unit, amount, price]) => ({
        type,
        description,
        unit,
        yield: Math.round(amount * yieldFactor * 100) / 100,
        price: Math.round(price * scale),
      })),
    };
  });
  return {
    code: spec.code,
    id: `ejemplo-${spec.code.toLowerCase()}`,
    name: spec.name,
    type: spec.type,
    region: spec.region,
    areaM2: spec.areaM2,
    floors: spec.floors,
    closeYear: spec.closeYear,
    uf: spec.uf,
    months: spec.months,
    ggPercent: spec.ggPercent,
    utilidadesPercent: spec.utilidadesPercent,
    netoUf: Math.round(spec.areaM2 * spec.ufPerM2),
    partidas,
  };
}

/** The base of example works, in the order they are cited (O1, O2, ...). */
export const SAMPLE_BASE: readonly BaseProject[] = SPECS.map(build);

/**
 * Specialties of a project (architecture, structure, electrical, plumbing...). Each sheet of the project belongs to
 * one: it comes suggested by the name or the prefix of the sheet and the person can change it. Nothing here is saved
 * by the backend: see `store.ts`.
 */
export const DISCIPLINES = ['arquitectura', 'estructura', 'electrica', 'sanitaria', 'agua_potable', 'alcantarillado', 'gas', 'clima', 'corrientes_debiles', 'pavimentacion'] as const;
export type DisciplineId = (typeof DISCIPLINES)[number];

export const isDiscipline = (value: unknown): value is DisciplineId => typeof value === 'string' && (DISCIPLINES as readonly string[]).includes(value);

export const DISCIPLINE_LABEL: Record<DisciplineId, string> = {
  arquitectura: 'Arquitectura',
  estructura: 'Estructura',
  electrica: 'Eléctrica',
  sanitaria: 'Sanitaria',
  agua_potable: 'Agua potable',
  alcantarillado: 'Alcantarillado',
  gas: 'Gas',
  clima: 'Clima',
  corrientes_debiles: 'Corrientes débiles',
  pavimentacion: 'Pavimentación y urbanización',
};

/** One colour per specialty, always shown next to its name (never alone). */
export const DISCIPLINE_COLOR: Record<DisciplineId, string> = {
  arquitectura: '#495057',
  estructura: '#862E9C',
  electrica: '#E8590C',
  sanitaria: '#1971C2',
  agua_potable: '#0C8599',
  alcantarillado: '#8C5A2B',
  gas: '#C99700',
  clima: '#2B8A3E',
  corrientes_debiles: '#C2255C',
  pavimentacion: '#5F3DC4',
};

/** The three groups of the 3D view. */
export const GROUPS = ['arquitectura', 'estructura', 'instalaciones'] as const;
export type GroupId = (typeof GROUPS)[number];
export const GROUP_LABEL: Record<GroupId, string> = { arquitectura: 'Arquitectura', estructura: 'Estructura', instalaciones: 'Instalaciones' };

export const groupOf = (discipline: DisciplineId): GroupId =>
  discipline === 'arquitectura' || discipline === 'pavimentacion' ? 'arquitectura' : discipline === 'estructura' ? 'estructura' : 'instalaciones';
export const isInstallation = (discipline: DisciplineId) => groupOf(discipline) === 'instalaciones';

/**
 * Typical height of the runs of each installation in the 3D view, in meters over the floor of the level. A guess to
 * edit: electrical goes at the ceiling, drainage under the slab.
 */
export const DEFAULT_RUN_HEIGHT_M: Record<DisciplineId, number> = {
  arquitectura: 0,
  estructura: 0,
  electrica: 2.3,
  sanitaria: -0.2,
  agua_potable: 2.1,
  alcantarillado: -0.2,
  gas: 2,
  clima: 2.3,
  corrientes_debiles: 2.2,
  pavimentacion: 0,
};

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The code of a sheet name: its leading letters when a number follows («ELE-101» is «ele»). */
export function sheetPrefix(name: string): string | null {
  return /^\s*([a-z]{1,4})[\s._-]*\d/.exec(fold(name))?.[1] ?? null;
}

const BY_PREFIX: Record<string, DisciplineId> = {
  a: 'arquitectura',
  arq: 'arquitectura',
  e: 'estructura',
  est: 'estructura',
  ele: 'electrica',
  el: 'electrica',
  san: 'sanitaria',
  sa: 'sanitaria',
  ap: 'agua_potable',
  alc: 'alcantarillado',
  al: 'alcantarillado',
  gas: 'gas',
  g: 'gas',
  cli: 'clima',
  cl: 'clima',
  hvac: 'clima',
  cd: 'corrientes_debiles',
  pav: 'pavimentacion',
  urb: 'pavimentacion',
  pv: 'pavimentacion',
};

/** Words of the name that say the specialty, in the order they are tried. */
const BY_WORD: readonly [RegExp, DisciplineId][] = [
  [/pavimentac|urbanizac|vereda/, 'pavimentacion'],
  [/corrientes debiles|voz y datos|cctv/, 'corrientes_debiles'],
  [/alcantarill|aguas servidas/, 'alcantarillado'],
  [/agua potable|agua fria|agua caliente/, 'agua_potable'],
  [/sanitari/, 'sanitaria'],
  [/electric|alumbrado|tablero/, 'electrica'],
  [/climatiz|ventilac|calefaccion|hvac/, 'clima'],
  [/\bgas\b/, 'gas'],
  [/estructur|fundacion|armadura|enfierradura/, 'estructura'],
  [/arquitect/, 'arquitectura'],
];

export type Inferred = { discipline: DisciplineId; /** `false` when nothing in the name said it and architecture is only the default. */ sure: boolean };

/** The specialty a sheet is suggested to have, by its prefix («SAN-101») or by the words of its name. */
export function inferDiscipline(name: string): Inferred {
  const prefix = sheetPrefix(name);
  const byPrefix = prefix ? BY_PREFIX[prefix] : undefined;
  if (byPrefix) return { discipline: byPrefix, sure: true };
  const text = fold(name);
  for (const [words, discipline] of BY_WORD) if (words.test(text)) return { discipline, sure: true };
  return { discipline: 'arquitectura', sure: false };
}

/** The nine areas of a study, in the order they are shown. */
export const AREA_IDS = ['estudios', 'oficina', 'adquisiciones', 'contabilidad', 'legal', 'prevencion', 'calidad', 'terreno', 'especialidades'] as const;
export type AreaId = (typeof AREA_IDS)[number];

export const AREA_LABEL: Record<AreaId, string> = {
  estudios: 'Estudios y presupuesto',
  oficina: 'Oficina técnica',
  adquisiciones: 'Adquisiciones',
  contabilidad: 'Finanzas',
  legal: 'Legal',
  prevencion: 'Prevención',
  calidad: 'Calidad',
  terreno: 'Terreno',
  especialidades: 'Especialidades',
};

/** Percent 1 to 100 of each area; `null` is an area with nothing counted yet; `no-aplica` is one that the bases do not ask for. */
export const NO_APLICA = 'no-aplica';

export type AvancePorArea = Record<AreaId, number | null | typeof NO_APLICA>;

export const SIN_AREAS: AvancePorArea = Object.fromEntries(AREA_IDS.map((id) => [id, null])) as AvancePorArea;

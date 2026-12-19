/** The nine areas of a study, in the order they are shown. */
export const AREA_IDS = ['estudios', 'tecnica', 'adquisiciones', 'finanzas', 'legal', 'prevencion', 'calidad', 'terreno', 'especialidades'] as const;
export type AreaId = (typeof AREA_IDS)[number];

export const AREA_LABEL: Record<AreaId, string> = {
  estudios: 'Estudios y presupuesto',
  tecnica: 'Oficina técnica',
  adquisiciones: 'Adquisiciones',
  finanzas: 'Finanzas',
  legal: 'Legal',
  prevencion: 'Prevención',
  calidad: 'Calidad',
  terreno: 'Terreno',
  especialidades: 'Especialidades',
};

/** Percent 0 to 100 of each area; `null` is an area with nothing to count yet. */
export type AvancePorArea = Record<AreaId, number | null>;

export const SIN_AREAS: AvancePorArea = Object.fromEntries(AREA_IDS.map((id) => [id, null])) as AvancePorArea;

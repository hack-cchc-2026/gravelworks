/**
 * How the screen names and shows each supuesto of the Takeoff (`defaults_centrales.yaml`). The server sends keys,
 * units and numbers; every word the person reads is chosen here.
 */

export const assumptionsKey = (projectId: string) => ['projects', projectId, 'study', 'assumptions'] as const;

export type Display = 'pct' | 'mult' | 'num';

export type SupuestoSpec = {
  label: string;
  /** How the value reads: a percentage (0,12 → 12 %), a multiplier (×1,00) or a number with its unit. */
  display: Display;
  /** The unit shown next to a plain number. */
  unit?: string;
  /** The range of the slider, in the stored unit. */
  min: number;
  max: number;
  step: number;
};

export type GroupId = 'plazo' | 'excavacion' | 'muros' | 'radier' | 'pintura' | 'escaleras' | 'ventanas';

export const GROUPS: { id: GroupId; label: string; keys: string[] }[] = [
  {
    id: 'plazo',
    label: 'Rendimientos y plazo',
    keys: ['excavacion_m3_dia', 'dias_habiles_mes', 'hormigon_m3_mes_torre', 'meses_pilas', 'meses_terminaciones', 'uso_equipo', 'uso_aseo', 'umbral_dos_gruas_m2'],
  },
  { id: 'excavacion', label: 'Excavación y pilas', keys: ['sobreexcavacion', 'modulo_pila', 'fraccion_pila'] },
  { id: 'muros', label: 'Muros de subterráneo', keys: ['fraccion_nucleo', 'huecos_nucleo', 'espesor_relativo'] },
  { id: 'radier', label: 'Radier', keys: ['relleno_radier'] },
  { id: 'pintura', label: 'Pintura interior', keys: ['cara_comun', 'descuento_pintura'] },
  { id: 'escaleras', label: 'Escaleras', keys: ['espesor_rampa', 'relieve', 'descanso_extra'] },
  { id: 'ventanas', label: 'Ventanas', keys: ['alto_ventana'] },
];

export const SPECS: Record<string, SupuestoSpec> = {
  excavacion_m3_dia: { label: 'Excavación diaria', display: 'num', unit: 'm³/día', min: 50, max: 800, step: 10 },
  dias_habiles_mes: { label: 'Días hábiles por mes', display: 'num', unit: 'días', min: 15, max: 26, step: 1 },
  hormigon_m3_mes_torre: { label: 'Hormigonado mensual por torre', display: 'num', unit: 'm³/mes', min: 100, max: 1500, step: 25 },
  meses_pilas: { label: 'Plazo de pilas', display: 'num', unit: 'meses', min: 0, max: 8, step: 0.5 },
  meses_terminaciones: { label: 'Plazo de terminaciones', display: 'num', unit: 'meses', min: 3, max: 20, step: 0.5 },
  uso_equipo: { label: 'Uso de equipos sobre el plazo', display: 'pct', min: 0, max: 1, step: 0.05 },
  uso_aseo: { label: 'Aseo sobre el plazo', display: 'pct', min: 0, max: 1, step: 0.05 },
  umbral_dos_gruas_m2: { label: 'Planta tipo para dos grúas', display: 'num', unit: 'm²', min: 200, max: 2000, step: 50 },
  sobreexcavacion: { label: 'Sobreexcavación', display: 'pct', min: 0, max: 0.4, step: 0.01 },
  modulo_pila: { label: 'Distancia entre pilas', display: 'num', unit: 'm', min: 2.5, max: 3, step: 0.05 },
  fraccion_pila: { label: 'Excavación de pila que va a hormigón', display: 'pct', min: 0.5, max: 1, step: 0.01 },
  fraccion_nucleo: { label: 'Perímetro del núcleo como muro interior', display: 'pct', min: 0, max: 1, step: 0.05 },
  huecos_nucleo: { label: 'Vanos en muros interiores', display: 'pct', min: 0, max: 0.5, step: 0.01 },
  espesor_relativo: { label: 'Espesor de muro respecto del núcleo', display: 'mult', min: 0.5, max: 1.5, step: 0.05 },
  relleno_radier: { label: 'Relleno bajo radier', display: 'num', unit: 'm', min: 0, max: 0.5, step: 0.01 },
  cara_comun: { label: 'Caras pintables por muro de pasillo', display: 'mult', min: 0, max: 3, step: 0.1 },
  descuento_pintura: { label: 'Descuento por vanos en pintura', display: 'pct', min: 0, max: 0.4, step: 0.01 },
  espesor_rampa: { label: 'Espesor de rampa respecto de la losa', display: 'mult', min: 0.5, max: 1.5, step: 0.05 },
  relieve: { label: 'Volumen de peldaños por m²', display: 'num', unit: 'm³/m²', min: 0.03, max: 0.15, step: 0.005 },
  descanso_extra: { label: 'Superficie extra de descansos', display: 'pct', min: 0, max: 1, step: 0.05 },
  alto_ventana: { label: 'Altura media de ventanas', display: 'num', unit: 'm', min: 0.6, max: 2.5, step: 0.05 },
};

const number = (value: number, decimals: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: decimals }).format(value);

/** «12 %», «×1,2» or «300 m³/día». */
export function formatValue(spec: SupuestoSpec, value: number): string {
  if (spec.display === 'pct') return `${number(value * 100, 1)} %`;
  if (spec.display === 'mult') return `×${number(value, 2)}`;
  return `${number(value, 3)}${spec.unit ? ` ${spec.unit}` : ''}`;
}

/** The number the field shows (percentages as 12, not 0,12). */
export const toField = (spec: SupuestoSpec, value: number) => (spec.display === 'pct' ? Math.round(value * 10000) / 100 : value);

/** The stored value of what the field shows. */
export const fromField = (spec: SupuestoSpec, shown: number) => (spec.display === 'pct' ? shown / 100 : shown);

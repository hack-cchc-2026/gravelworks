/**
 * The assumptions of the pre-design of the structure. Each one has a default, a unit, where it comes from and a help
 * text. The person can change any of them; what is not changed follows the default. Nothing here is a design value:
 * the module only estimates quantities.
 */

/** Where a value comes from: a standard, a rule of thumb or an assumption of this module. */
export type Origin = 'Norma' | 'Regla práctica' | 'Supuesto';

export const ASSUMPTION_GROUPS = ['cargas', 'losas', 'vigas', 'pilares', 'muros', 'fundaciones', 'acero', 'sismo'] as const;
export type AssumptionGroup = (typeof ASSUMPTION_GROUPS)[number];

export const GROUP_LABEL: Record<AssumptionGroup, string> = {
  cargas: 'Cargas',
  losas: 'Losas',
  vigas: 'Vigas',
  pilares: 'Pilares',
  muros: 'Muros',
  fundaciones: 'Fundaciones',
  acero: 'Acero por m³ de hormigón',
  sismo: 'Efecto de la zona sísmica y del suelo en el acero',
};

export type AssumptionKey =
  | 'concreteDensity'
  | 'finishesLoad'
  | 'liveHousing'
  | 'liveOffice'
  | 'slabDivisor'
  | 'slabMinThickness'
  | 'beamDivisor'
  | 'beamWidthRatio'
  | 'beamMinWidth'
  | 'beamSpansPerColumn'
  | 'columnStressRatio'
  | 'columnMinSide'
  | 'wallMinThickness'
  | 'wallOpeningsPct'
  | 'footingSelfWeight'
  | 'stripMinWidth'
  | 'stripMinHeight'
  | 'padMinSide'
  | 'padMinHeight'
  | 'steelFoundations'
  | 'steelWalls'
  | 'steelSlabs'
  | 'steelBeams'
  | 'steelColumns'
  | 'seismicZone1'
  | 'seismicZone2'
  | 'seismicZone3'
  | 'soilAbc'
  | 'soilD'
  | 'soilE';

export type AssumptionDef = {
  key: AssumptionKey;
  group: AssumptionGroup;
  label: string;
  unit: string;
  value: number;
  origin: Origin;
  help: string;
};

const def = (group: AssumptionGroup, key: AssumptionKey, label: string, unit: string, value: number, origin: Origin, help: string): AssumptionDef => ({
  key,
  group,
  label,
  unit,
  value,
  origin,
  help,
});

export const ASSUMPTIONS: readonly AssumptionDef[] = [
  def('cargas', 'concreteDensity', 'Peso del hormigón armado', 'kN/m³', 25, 'Regla práctica', 'Valor usual de 2.500 kgf/m³. NCh1537 trae los pesos de los materiales: confirma el valor en la edición vigente.'),
  def('cargas', 'finishesLoad', 'Terminaciones y tabiques repartidos', 'kPa', 1, 'Supuesto', 'Pavimento, cielo y tabiquería liviana por m² de losa. Cámbialo si el proyecto tiene terminaciones pesadas.'),
  def('cargas', 'liveHousing', 'Sobrecarga de uso en vivienda', 'kPa', 2, 'Supuesto', 'Referencia: NCh1537, sobrecargas de uso, vivienda de uso general, 2,0 kPa (200 kgf/m²). Verifica el valor en la edición vigente de la norma.'),
  def('cargas', 'liveOffice', 'Sobrecarga de uso en oficina', 'kPa', 2.5, 'Supuesto', 'Referencia: NCh1537, sobrecargas de uso, oficinas en áreas privadas sin equipos, 2,5 kPa (250 kgf/m²). Las áreas públicas piden más. Verifica el valor en la edición vigente de la norma.'),
  def('losas', 'slabDivisor', 'Espesor de losa: luz dividida por', '', 30, 'Regla práctica', 'Losa apoyada en muros o vigas: espesor entre luz/30 y luz/35. Con 30 queda del lado seguro.'),
  def('losas', 'slabMinThickness', 'Espesor mínimo de losa', 'm', 0.12, 'Supuesto', 'Piso mínimo para no bajar de un espesor poco práctico de hormigonar.'),
  def('vigas', 'beamDivisor', 'Alto de viga: luz dividida por', '', 11, 'Regla práctica', 'Viga entre luz/10 y luz/12 de alto total. Se redondea hacia arriba a 5 cm.'),
  def('vigas', 'beamWidthRatio', 'Ancho de viga sobre su alto', '', 0.5, 'Regla práctica', 'Ancho cercano a la mitad del alto.'),
  def('vigas', 'beamMinWidth', 'Ancho mínimo de viga', 'm', 0.2, 'Supuesto', 'Ancho mínimo para colocar la armadura.'),
  def('vigas', 'beamSpansPerColumn', 'Tramos de viga por pilar', '', 2, 'Regla práctica', 'En una grilla regular, cada pilar trae un tramo de viga en cada dirección.'),
  def('pilares', 'columnStressRatio', 'Carga axial admisible sobre f\'c', '', 0.35, 'Regla práctica', 'Área del pilar = carga de servicio / (este factor x f\'c). Es una regla para predimensionar, no una verificación.'),
  def('pilares', 'columnMinSide', 'Lado mínimo de pilar', 'm', 0.25, 'Supuesto', 'Lado mínimo de un pilar cuadrado.'),
  def('muros', 'wallMinThickness', 'Espesor mínimo de muro de hormigón', 'm', 0.15, 'Supuesto', 'Espesor mínimo de partida. Confirma el espesor con el ingeniero.'),
  def('muros', 'wallOpeningsPct', 'Descuento por vanos', '%', 15, 'Supuesto', 'Puertas y ventanas que se descuentan del muro. Si mediste los vanos, ponlo en 0.'),
  def('fundaciones', 'footingSelfWeight', 'Mayoración por peso propio de la fundación', '', 1.1, 'Supuesto', 'Se multiplica la carga que baja por este factor para incluir la fundación y el relleno.'),
  def('fundaciones', 'stripMinWidth', 'Ancho mínimo de fundación corrida', 'm', 0.4, 'Supuesto', 'Ancho mínimo de excavación y hormigonado.'),
  def('fundaciones', 'stripMinHeight', 'Alto mínimo de fundación corrida', 'm', 0.3, 'Supuesto', 'El alto es el mayor entre este mínimo y el vuelo (de la cara del muro al borde).'),
  def('fundaciones', 'padMinSide', 'Lado mínimo de zapata aislada', 'm', 0.8, 'Supuesto', 'Lado mínimo de una zapata cuadrada.'),
  def('fundaciones', 'padMinHeight', 'Alto mínimo de zapata aislada', 'm', 0.4, 'Supuesto', 'El alto es el mayor entre este mínimo y el vuelo.'),
  def('acero', 'steelFoundations', 'Fundaciones', 'kg/m³', 70, 'Regla práctica', 'Cuantía típica de acero por m³ de hormigón en fundaciones.'),
  def('acero', 'steelWalls', 'Muros', 'kg/m³', 80, 'Regla práctica', 'Cuantía típica de acero por m³ de hormigón en muros.'),
  def('acero', 'steelSlabs', 'Losas', 'kg/m³', 100, 'Regla práctica', 'Cuantía típica de acero por m³ de hormigón en losas.'),
  def('acero', 'steelBeams', 'Vigas', 'kg/m³', 130, 'Regla práctica', 'Cuantía típica de acero por m³ de hormigón en vigas.'),
  def('acero', 'steelColumns', 'Pilares', 'kg/m³', 180, 'Regla práctica', 'Cuantía típica de acero por m³ de hormigón en pilares.'),
  def('sismo', 'seismicZone1', 'Zona sísmica 1', 'x', 1, 'Supuesto', 'Multiplica el acero de muros, vigas y pilares. Las zonas son las de NCh433.'),
  def('sismo', 'seismicZone2', 'Zona sísmica 2', 'x', 1.1, 'Supuesto', 'Multiplica el acero de muros, vigas y pilares. Las zonas son las de NCh433.'),
  def('sismo', 'seismicZone3', 'Zona sísmica 3', 'x', 1.2, 'Supuesto', 'Multiplica el acero de muros, vigas y pilares. Las zonas son las de NCh433.'),
  def('sismo', 'soilAbc', 'Suelo A, B o C', 'x', 1, 'Supuesto', 'Multiplica el acero de muros, vigas y pilares según el tipo de suelo.'),
  def('sismo', 'soilD', 'Suelo D', 'x', 1.05, 'Supuesto', 'Multiplica el acero de muros, vigas y pilares según el tipo de suelo.'),
  def('sismo', 'soilE', 'Suelo E', 'x', 1.1, 'Supuesto', 'Multiplica el acero de muros, vigas y pilares según el tipo de suelo.'),
];

export type Assumptions = Record<AssumptionKey, number>;
export type AssumptionOverrides = Partial<Record<AssumptionKey, number>>;

export const DEFAULT_ASSUMPTIONS = Object.fromEntries(ASSUMPTIONS.map((item) => [item.key, item.value])) as Assumptions;

export const isAssumptionKey = (value: string): value is AssumptionKey => value in DEFAULT_ASSUMPTIONS;

/** The values in force: the defaults, with what the person changed on top. */
export function resolveAssumptions(overrides: AssumptionOverrides = {}): Assumptions {
  return { ...DEFAULT_ASSUMPTIONS, ...overrides };
}

/** The steel of the project: fixed. NCh204 names the grade A630-420H and its yield stress. */
export const STEEL = { name: 'A630-420H', fy: 420, origin: 'Norma' as Origin, help: 'Acero de refuerzo A630-420H, límite de fluencia 420 MPa (NCh204).' };

export const CONCRETE_GRADES = ['G17', 'G20', 'G25', 'G30', 'G35'] as const;
export type ConcreteGrade = (typeof CONCRETE_GRADES)[number];
export const DEFAULT_GRADE: ConcreteGrade = 'G25';

/** f'c in MPa read from the number of the grade. It is an assumption: confirm it with the specification. */
export const fcOf = (grade: ConcreteGrade): number => Number(grade.slice(1));

/** The notice that stays on screen: what this module is and is not. */
export const DISCLAIMER = 'Predimensionamiento para estimar cantidades. No reemplaza el cálculo del ingeniero estructural.';

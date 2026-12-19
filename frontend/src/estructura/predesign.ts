import { fcOf, resolveAssumptions, type Assumptions, type ConcreteGrade } from './assumptions';
import { beamSection, columnSide, columnsPerLevel, padFooting, slabLoads, slabThickness, stripFooting, wallVolume, type Loads, type Use } from './formulas';

export type SeismicZone = 1 | 2 | 3;
export const SEISMIC_ZONES: readonly SeismicZone[] = [1, 2, 3];
export type SoilType = 'A' | 'B' | 'C' | 'D' | 'E';
export const SOIL_TYPES: readonly SoilType[] = ['A', 'B', 'C', 'D', 'E'];

/** What the pre-design starts from. Every number is already resolved: the measured totals or what the person wrote. */
export type StructureInputs = {
  levels: number;
  /** Height of one floor, in m. */
  floorHeight: number;
  /** m² of slab of the whole building, every level. */
  slabArea: number;
  /** m of wall of the whole building, every level. */
  wallLength: number;
  /** Typical span between supports, in m. */
  span: number;
  use: Use;
  zone: SeismicZone;
  soil: SoilType;
  /** Allowable stress of the soil, in kPa. */
  soilStress: number;
  grade: ConcreteGrade;
  /** Columns per level, or `null` to take the ones the tributary area asks for. */
  columns: number | null;
};

export const ELEMENT_ORDER = ['fundaciones', 'muros', 'losas', 'vigas', 'pilares'] as const;
export type StructuralElement = (typeof ELEMENT_ORDER)[number];

export type ElementQuantities = {
  element: StructuralElement;
  /** m³ of concrete. */
  concrete: number;
  /** kg of steel. */
  steel: number;
  /** m² of formwork. */
  formwork: number;
  /** The dimensions that gave them, one line each. */
  detail: string[];
};

export type Totals = { concrete: number; steel: number; formwork: number };

export type Predesign = {
  loads: Loads;
  slabThickness: number;
  columnsPerLevel: number;
  columnTributary: number;
  elements: ElementQuantities[];
  total: Totals;
};

const clean = (value: number, min = 0): number => (Number.isFinite(value) && value > min ? value : min);

const m = (value: number): string => new Intl.NumberFormat('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

function seismicFactor(inputs: StructureInputs, a: Assumptions): number {
  const zone = inputs.zone === 1 ? a.seismicZone1 : inputs.zone === 2 ? a.seismicZone2 : a.seismicZone3;
  const soil = inputs.soil === 'D' ? a.soilD : inputs.soil === 'E' ? a.soilE : a.soilAbc;
  return zone * soil;
}

/**
 * The quantities of concrete, steel and formwork of each element, from the inputs and the assumptions.
 * Loads: service (dead + live), no earthquake or wind. A foundation exists only under the walls and columns of the
 * first level. See the notes in each formula; nothing here replaces the calculation of the structural engineer.
 */
export function predesign(raw: StructureInputs, overrides: Partial<Assumptions> = {}): Predesign {
  const a = resolveAssumptions(overrides);
  const levels = Math.max(1, Math.round(clean(raw.levels, 1)));
  const height = clean(raw.floorHeight);
  const span = clean(raw.span);
  const slabArea = clean(raw.slabArea);
  const wallLength = clean(raw.wallLength);
  const soilStress = Math.max(1, clean(raw.soilStress));
  const fc = fcOf(raw.grade);
  const live = raw.use === 'oficina' ? a.liveOffice : a.liveHousing;
  const seismic = seismicFactor(raw, a);

  const levelArea = slabArea / levels;
  const wallPerLevel = wallLength / levels;

  // Slab.
  const hSlab = slabThickness(span, a.slabDivisor, a.slabMinThickness);
  const loads = slabLoads(hSlab, live, a.concreteDensity, a.finishesLoad);
  const slabConcrete = slabArea * hSlab;
  const perimeter = 4 * Math.sqrt(levelArea) * levels;
  const slabs: ElementQuantities = {
    element: 'losas',
    concrete: slabConcrete,
    steel: slabConcrete * a.steelSlabs,
    formwork: slabArea + perimeter * hSlab,
    detail: [`Espesor ${m(hSlab)} m (luz ${m(span)} m)`, `${m(slabArea)} m² en ${levels} ${levels === 1 ? 'nivel' : 'niveles'}`],
  };

  // Walls.
  const thickness = a.wallMinThickness;
  const wallConcrete = wallVolume(wallLength, height, thickness, a.wallOpeningsPct);
  const walls: ElementQuantities = {
    element: 'muros',
    concrete: wallConcrete,
    steel: wallConcrete * a.steelWalls * seismic,
    formwork: 2 * wallLength * height * (1 - a.wallOpeningsPct / 100),
    detail: [`Espesor ${m(thickness)} m, alto ${m(height)} m`, `${m(wallLength)} m de muro`],
  };

  // Columns, by tributary area.
  const tributary = span * span;
  const perLevel = raw.columns === null ? columnsPerLevel(levelArea, wallPerLevel, span, tributary) : Math.max(0, Math.round(raw.columns));
  const columnCount = perLevel * levels;
  const axial = loads.service * tributary * levels;
  const side = perLevel > 0 ? columnSide(axial, fc, a.columnStressRatio, a.columnMinSide) : 0;
  const columnConcrete = side * side * height * columnCount;
  const columns: ElementQuantities = {
    element: 'pilares',
    concrete: columnConcrete,
    steel: columnConcrete * a.steelColumns * seismic,
    formwork: 4 * side * height * columnCount,
    detail:
      perLevel > 0
        ? [`${columnCount} un de ${m(side)} x ${m(side)} m`, `Carga axial ${m(axial)} kN por pilar (${m(tributary)} m² tributarios)`]
        : ['Sin pilares: los muros llevan la losa'],
  };

  // Beams: a span of beam for each direction of each column.
  const beam = beamSection(span, a.beamDivisor, a.beamWidthRatio, a.beamMinWidth, hSlab);
  const beamLength = perLevel > 0 ? columnCount * a.beamSpansPerColumn * span : 0;
  const beamConcrete = beam.width * beam.stem * beamLength;
  const beams: ElementQuantities = {
    element: 'vigas',
    concrete: beamConcrete,
    steel: beamConcrete * a.steelBeams * seismic,
    formwork: (beam.width + 2 * beam.stem) * beamLength,
    detail: beamLength > 0 ? [`${m(beam.width)} x ${m(beam.height)} m (${m(beam.stem)} m bajo la losa)`, `${m(beamLength)} m de viga`] : ['Sin vigas: no hay pilares'],
  };

  // Foundations: strip under the walls of the first level, pads under its columns.
  const line = levels * (loads.service * (span / 2) + a.concreteDensity * thickness * height);
  const strip = stripFooting(line, soilStress, thickness, a.footingSelfWeight, a.stripMinWidth, a.stripMinHeight);
  const stripConcrete = strip.width * strip.height * wallPerLevel;
  const pad = padFooting(axial, soilStress, side, a.footingSelfWeight, a.padMinSide, a.padMinHeight);
  const padConcrete = perLevel > 0 ? pad.side * pad.side * pad.height * perLevel : 0;
  const footings: ElementQuantities = {
    element: 'fundaciones',
    concrete: stripConcrete + padConcrete,
    steel: (stripConcrete + padConcrete) * a.steelFoundations,
    formwork: 2 * strip.height * wallPerLevel + (perLevel > 0 ? 4 * pad.side * pad.height * perLevel : 0),
    detail: [
      ...(wallPerLevel > 0 ? [`Corrida ${m(strip.width)} x ${m(strip.height)} m, ${m(wallPerLevel)} m`] : []),
      ...(perLevel > 0 ? [`${perLevel} zapatas de ${m(pad.side)} x ${m(pad.side)} x ${m(pad.height)} m`] : []),
    ],
  };

  const byElement = { fundaciones: footings, muros: walls, losas: slabs, vigas: beams, pilares: columns };
  const elements = ELEMENT_ORDER.map((element) => byElement[element]);
  const total = elements.reduce<Totals>(
    (sum, item) => ({ concrete: sum.concrete + item.concrete, steel: sum.steel + item.steel, formwork: sum.formwork + item.formwork }),
    { concrete: 0, steel: 0, formwork: 0 },
  );
  return { loads, slabThickness: hSlab, columnsPerLevel: perLevel, columnTributary: tributary, elements, total };
}

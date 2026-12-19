/**
 * The printable model of the whole building: the same `prepareMaqueta` of one sheet, fed with the solids of every
 * level. A level that cannot be put in meters stays out (and is named) instead of stopping the whole building.
 * No roof is invented: the top is the highest slab measured, and when none closes the model the notice says so.
 */
import { SHEET_REASONS, type Lift } from '../geometry';
import { prepareMaqueta, type MaquetaState } from '../maqueta/exportMaqueta';
import type { BuildingLift } from './liftBuilding';

const cm = (meters: number) => `${Math.round(meters * 100)} cm`;

/** What the person should know about the model of the building before printing it, or `null` when nothing. */
export function buildingWarnings(building: BuildingLift): string[] {
  const nameOf = new Map(building.levels.map((level) => [level.levelId, level.name]));
  const warnings: string[] = [];
  const left = building.levels.filter((level) => level.missing || level.problem !== null).map((level) => level.name);
  if (left.length > 0) warnings.push(`Quedan fuera por no tener escala o tamaño: ${left.join(', ')}.`);
  for (const note of building.notes) {
    if (note.kind === 'gap') {
      warnings.push(`${nameOf.get(note.levelId)} queda ${cm(note.meters)} sobre los muros de ${nameOf.get(note.belowId)}: revisa su cota.`);
    } else {
      warnings.push(
        note.topSlabLevelId
          ? `Sin cubierta medida: la losa más alta es la de ${nameOf.get(note.topSlabLevelId)} y la maqueta queda abierta arriba.`
          : 'Sin cubierta medida: no hay losas y la maqueta queda abierta arriba.',
      );
    }
  }
  return warnings;
}

/** The lift the maqueta reads: the building without the sheet reasons of the levels left out, which are warnings. */
export function maquetaLiftOf(building: BuildingLift): Lift {
  return { ...building, pending: building.pending.filter((item) => !SHEET_REASONS.includes(item.reason)) };
}

/** The model of the visible solids of the building, or why there is none. */
export function prepareBuildingMaqueta(building: BuildingLift, hidden: ReadonlySet<string>): MaquetaState {
  return prepareMaqueta(
    maquetaLiftOf(building),
    building.solids.filter((solid) => !hidden.has(solid.conditionId)),
  );
}

/** The few words said after the download, next to the scale and size: the roof first, it is what the eye misses. */
export function shortWarning(building: BuildingLift | null): string {
  if (!building) return '';
  return building.notes.some((note) => note.kind === 'no_roof') ? 'Sin cubierta medida.' : 'Revisa los avisos.';
}

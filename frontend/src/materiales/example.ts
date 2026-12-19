import { MOCK_SEED } from '../api/mock';
import type { MaterialItem, MaterialesState } from './store';

/** Fixed ids of the partidas of the sample building (see `api/mock.ts`). */
const MURO = '5eed0000-0000-4000-8000-000000000401';
const RADIER = '5eed0000-0000-4000-8000-000000000405';
const { tabique: TABIQUE, pilar: PILAR, losa: LOSA, artefactos: ARTEFACTOS } = MOCK_SEED.buildingConditionIds;

/**
 * The materials of the sample building for the simulated app, so the costs view has lines to follow. Names,
 * specifications and units are the ones the sample quotes and the reference APUs use. Rates are invented round examples,
 * not a real work's. Never used outside the simulation.
 */
export function exampleMateriales(): MaterialesState {
  const base = { kind: 'estructural', brand: '', model: '', color: '', grade: '' } as const;
  const structural = (id: string, conditionId: string, name: string, grade: string, unit: MaterialItem['unit'], rate: number): MaterialItem => ({
    ...base,
    id,
    conditionId,
    qkey: 'volume.M3',
    name,
    grade,
    unit,
    rate,
  });
  const concrete = (id: string, conditionId: string) => structural(id, conditionId, 'Hormigón premezclado', 'H25', 'm³', 1.05);
  const steel = (id: string, conditionId: string, rate: number) => structural(id, conditionId, 'Acero de refuerzo', 'A630-420H', 'kg', rate);
  const formwork = (id: string, conditionId: string, rate: number) => structural(id, conditionId, 'Moldaje', 'Fenólico 18 mm', 'm²', rate);
  const finish = (id: string, conditionId: string, qkey: string, name: string, model: string, unit: MaterialItem['unit'], rate: number): MaterialItem => ({
    ...base,
    id,
    conditionId,
    qkey,
    name,
    kind: 'terminacion',
    brand: 'Genérica',
    model,
    color: 'Blanco',
    unit,
    rate,
  });
  return {
    items: [
      concrete('ej-mat-h-muro', MURO),
      steel('ej-mat-a-muro', MURO, 80),
      formwork('ej-mat-m-muro', MURO, 10),
      concrete('ej-mat-h-losa', LOSA),
      steel('ej-mat-a-losa', LOSA, 70),
      formwork('ej-mat-m-losa', LOSA, 7),
      concrete('ej-mat-h-pilar', PILAR),
      steel('ej-mat-a-pilar', PILAR, 150),
      formwork('ej-mat-m-pilar', PILAR, 13),
      structural('ej-mat-malla', RADIER, 'Malla electrosoldada', 'ACMA C-92', 'm²', 10),
      finish('ej-mat-yeso', TABIQUE, 'surfaceAreaBothSides.SM', 'Placa de yeso cartón', 'ST 12,5 mm', 'm²', 1),
      finish('ej-mat-pintura', TABIQUE, 'surfaceAreaBothSides.SM', 'Pintura látex', 'Látex interior', 'L', 0.25),
      finish('ej-mat-artefacto', ARTEFACTOS, 'count.EA', 'Artefacto sanitario', 'Lavamanos', 'un', 1),
    ],
    estimates: [],
    losses: {},
    elements: {},
  };
}

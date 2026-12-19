import { isRecord, savedSource } from './source';

/** Presupuesto (PR #48, key `gw:apu:<projectId>`): the analysis of unit prices (APU) written for the rows of the itemizado. */
export type PresupuestoData = { apuRows: number };

export const presupuestoSource = savedSource<PresupuestoData>('presupuesto', 'gw:apu', (data) => {
  if (!isRecord(data) || !isRecord(data.apus)) return null;
  const apuRows = Object.values(data.apus).filter((apu) => isRecord(apu) && Array.isArray(apu.lines) && apu.lines.length > 0).length;
  return { apuRows };
});

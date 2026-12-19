import { readApus, readSettings, type PresupuestoSettings } from '../../presupuesto/stores';
import { readSaved, type ResumenSource } from './source';

/**
 * Presupuesto (`gw:apu:<projectId>` and `gw:presupuesto:<projectId>`): the APUs written for the rows of the itemizado and
 * the percentages of the offer. It is in `dev`, so it reads them with its own parsers.
 */
export type PresupuestoData = { apuRows: number; settings: PresupuestoSettings };

const raw = (prefix: string, projectId: string): string | null => {
  const saved = readSaved(prefix, projectId);
  return saved === null ? null : JSON.stringify(saved);
};

export const presupuestoSource: ResumenSource<PresupuestoData> = {
  id: 'presupuesto',
  read(projectId) {
    const apus = raw('gw:apu', projectId);
    const settings = raw('gw:presupuesto', projectId);
    // Neither saved: the module was never used in this project.
    if (apus === null && settings === null) return null;
    return { apuRows: Object.keys(readApus(apus)).length, settings: readSettings(settings) };
  },
};

/** Keys of the rows (`priceKey`) that have an APU written. */
export function apuKeysOf(projectId: string): Set<string> {
  return new Set(Object.keys(readApus(raw('gw:apu', projectId))));
}

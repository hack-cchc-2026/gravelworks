import { readGastos } from '../../gastos/store';
import type { GastosState } from '../../gastos/model';
import { readApus, readSettings, type PresupuestoSettings } from '../../presupuesto/stores';
import { readSaved, type ResumenSource } from './source';

/**
 * Presupuesto (`gw:apu:<projectId>` and `gw:presupuesto:<projectId>`): the APUs written for the rows of the itemizado and
 * the percentages of the offer. It is in `dev`, so it reads them with its own parsers.
 */
export type PresupuestoData = { apuRows: number; settings: PresupuestoSettings; /** The detail of gastos generales (`gw:gastos:<projectId>`), when saved. */ gastos?: GastosState | null };

const raw = (prefix: string, projectId: string): string | null => {
  const saved = readSaved(prefix, projectId);
  return saved === null ? null : JSON.stringify(saved);
};

export const presupuestoSource: ResumenSource<PresupuestoData> = {
  id: 'presupuesto',
  read(projectId) {
    const apus = raw('gw:apu', projectId);
    const settings = raw('gw:presupuesto', projectId);
    const gastos = raw('gw:gastos', projectId);
    // None saved: the module was never used in this project.
    if (apus === null && settings === null && gastos === null) return null;
    return { apuRows: Object.keys(readApus(apus)).length, settings: readSettings(settings), ...(gastos === null ? {} : { gastos: readGastos(gastos) }) };
  },
};

/** Keys of the rows (`priceKey`) that have an APU written. */
export function apuKeysOf(projectId: string): Set<string> {
  return new Set(Object.keys(readApus(raw('gw:apu', projectId))));
}

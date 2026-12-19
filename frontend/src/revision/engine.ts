import type { RevisionInput } from './input';
import { REGLAS_INCONSISTENCIA } from './inconsistencias';
import { REGLAS_SUPUESTO } from './supuestos';
import { GRAVEDADES, type Gravedad, type Hallazgo, type Inconsistencia, type Supuesto } from './types';

export type Revision = { inconsistencias: Inconsistencia[]; supuestos: Supuesto[] };

const orden = (a: Gravedad, b: Gravedad): number => GRAVEDADES.indexOf(a) - GRAVEDADES.indexOf(b);

/** The first finding of an id wins: two rules never list the same thing twice. */
function unicos<T extends Hallazgo>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && !!seen.add(item.id));
}

/**
 * Reads what the modules hold and says what does not add up (inconsistencias) and what the app assumes (supuestos).
 * `externos` are findings from a source that is not a rule here (the crossing of disciplines): they join by their type.
 * Pure: the same input gives the same list, most serious first.
 */
export function buildRevision(input: RevisionInput, externos: readonly Hallazgo[] = []): Revision {
  const propias = REGLAS_INCONSISTENCIA.flatMap((regla) => regla(input));
  const supuestos = REGLAS_SUPUESTO.flatMap((regla) => regla(input));
  const todas = [...propias, ...externos.filter((item): item is Inconsistencia => item.tipo === 'inconsistencia')];
  const todosSupuestos = [...supuestos, ...externos.filter((item): item is Supuesto => item.tipo === 'supuesto')];
  return {
    inconsistencias: unicos(todas).sort((a, b) => orden(a.gravedad, b.gravedad)),
    supuestos: unicos(todosSupuestos).sort((a, b) => orden(a.gravedad, b.gravedad)),
  };
}

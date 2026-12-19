import { originEsSimilar } from '../../comparables/similar';
import { readGastos } from '../../gastos/store';
import { gastosProgress } from '../../gastos/model';
import { plural } from '../../lib/format';
import { isComplete, notasOf } from '../../notas/model';
import { readNotas } from '../../notas/store';
import { readApus } from '../../presupuesto/stores';
import type { ResumenSource } from './source';

// The three modules that came after the summary (Gastos generales, Notas al presupuesto and Comparar con proyectos
// similares) are read here, with the parsers of each module, from what it saved in the browser.

/** What a front of the study counts when its module reports it: things done out of the total, and a line that says it. */
export type FrenteData = { done: number; total: number; detail: string | null };

const raw = (prefix: string, projectId: string): string | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(`${prefix}:${projectId}`);
  } catch {
    return null;
  }
};

/**
 * Gastos generales (`gw:gastos:<projectId>`): the rows that carry their own price, out of all of them. A row that
 * still has the value of the template counts as not done: it is an example, not a decision of the person.
 */
export const gastosSource: ResumenSource<FrenteData> = {
  id: 'gastos',
  read(projectId) {
    const saved = raw('gw:gastos', projectId);
    if (saved === null) return null;
    const { rows } = readGastos(saved);
    if (rows.length === 0) return null;
    const progress = gastosProgress(rows);
    const own = rows.filter((row) => !row.example && row.price !== null).length;
    const ejemplos = progress.examples > 0 ? ` · ${plural(progress.examples, 'fila sigue', 'filas siguen')} con valores de ejemplo` : '';
    const sinPrecio = rows.filter((row) => !row.example && row.price === null).length;
    const faltan = sinPrecio > 0 ? ` · ${plural(sinPrecio, 'fila sin precio', 'filas sin precio')}` : '';
    const detail = own === 0 && progress.examples === rows.length
      ? `${plural(rows.length, 'fila sigue', 'filas siguen')} con valores de ejemplo: ajústalas a tu obra.`
      : `${own} de ${plural(rows.length, 'fila', 'filas')} con precio propio${ejemplos}${faltan}.`;
    return { done: own, total: rows.length, detail };
  },
};

/** Notas al presupuesto (`gw:notas:<projectId>`): the notes with text and no field left between brackets, out of all of them. */
export const notasSource: ResumenSource<FrenteData> = {
  id: 'notas',
  read(projectId) {
    const saved = raw('gw:notas', projectId);
    if (saved === null) return null;
    const { items } = readNotas(saved);
    if (items.length === 0) return null;
    const done = items.filter(isComplete).length;
    const tecnicas = notasOf(items, 'tecnicas').length;
    const generales = notasOf(items, 'generales').length;
    return { done, total: items.length, detail: `${done} de ${plural(items.length, 'nota completa', 'notas completas')} · ${plural(tecnicas, 'técnica', 'técnicas')} y ${plural(generales, 'general', 'generales')}.` };
  },
};

/** Rows (`priceKey`) whose APU came from the comparison with similar projects (`gw:apu:<projectId>`, by its origin). */
export const similaresSource: ResumenSource<readonly string[]> = {
  id: 'similares',
  read(projectId) {
    const saved = raw('gw:apu', projectId);
    if (saved === null) return null;
    return Object.entries(readApus(saved))
      .filter(([, apu]) => originEsSimilar(apu.origin))
      .map(([key]) => key);
  },
};

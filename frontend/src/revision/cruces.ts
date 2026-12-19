import type { FuenteCruces, Hallazgo } from './types';

/**
 * The crossing of disciplines (architecture against paving, for instance) lives in its own module. It registers a source
 * here when it is in the app; without one the review simply has no findings from it, and nothing breaks.
 */
const fuentes = new Map<string, FuenteCruces>();

/** Registers (or replaces) a source of findings that cross disciplines. Returns how to remove it. */
export function registrarFuenteCruces(id: string, fuente: FuenteCruces): () => void {
  fuentes.set(id, fuente);
  return () => {
    if (fuentes.get(id) === fuente) fuentes.delete(id);
  };
}

export const hayFuentesCruces = (): boolean => fuentes.size > 0;

/** What every registered source finds. A source that fails is left out: the rest of the review still shows. */
export function hallazgosDeCruces(projectId: string): Hallazgo[] {
  const found: Hallazgo[] = [];
  for (const fuente of fuentes.values()) {
    try {
      found.push(...fuente(projectId));
    } catch {
      // One broken source must not take the whole review down.
    }
  }
  return found;
}

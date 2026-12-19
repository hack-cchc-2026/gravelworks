import type { ResumenSource } from './source';

/**
 * A source of a module that is not in the app yet (Gastos generales, Notas al presupuesto, precios de proyectos
 * parecidos). It reads nothing until the module connects with `plug`, so the rows of «Avance del estudio» that depend
 * on it say «Sin iniciar» instead of inventing a number. Connecting a module is one call, made in the module.
 */
export type PluggableSource<T> = ResumenSource<T> & {
  /** Connects the reader of the module; `null` disconnects it. */
  plug(read: ((projectId: string) => T | null) | null): void;
};

export function pluggableSource<T>(id: string): PluggableSource<T> {
  let reader: ((projectId: string) => T | null) | null = null;
  return {
    id,
    read: (projectId) => reader?.(projectId) ?? null,
    plug(read) {
      reader = read;
    },
  };
}

/** What a front of the study counts when its module reports it: things done out of the total, and a line that says it. */
export type FrenteData = { done: number; total: number; detail: string | null };

export const gastosSource = pluggableSource<FrenteData>('gastos');
export const notasSource = pluggableSource<FrenteData>('notas');
/** Keys of the rows (`priceKey`) whose price comes from the comparison with similar projects. */
export const similaresSource = pluggableSource<readonly string[]>('similares');

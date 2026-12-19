import type { FuenteFn } from './types';

/** Los nombres de las fuentes que se conectan desde otras ramas. Cada rama llama `registrarFuente(NOMBRE, fn)`. */
export const FUENTE_REVISION = 'revision-inconsistencias';
export const FUENTE_PLANOS = 'cruces-de-planos';
export const FUENTE_INMOBILIARIA = 'cadena-inmobiliaria';
export const FUENTE_COSTOS = 'costos-de-materiales';
export const FUENTE_ESTRUCTURA = 'estructura';

export const FUENTES_REGISTRABLES = [FUENTE_REVISION, FUENTE_PLANOS, FUENTE_INMOBILIARIA, FUENTE_COSTOS, FUENTE_ESTRUCTURA] as const;

const registradas = new Map<string, FuenteFn>();

/** Conecta una fuente. Con el mismo nombre reemplaza a la anterior. Devuelve cómo desconectarla. */
export function registrarFuente(nombre: string, fn: FuenteFn): () => void {
  registradas.set(nombre, fn);
  return () => {
    if (registradas.get(nombre) === fn) registradas.delete(nombre);
  };
}

export function fuentesRegistradas(): { nombre: string; fn: FuenteFn }[] {
  return [...registradas].map(([nombre, fn]) => ({ nombre, fn }));
}

export function nombresRegistrados(): string[] {
  return [...registradas.keys()];
}

/** Para las pruebas. */
export function limpiarFuentes(): void {
  registradas.clear();
}

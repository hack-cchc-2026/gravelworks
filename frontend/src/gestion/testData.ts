import { ejemploGestion } from './ejemplo';
import type { GestionState, Persona, Tarea } from './types';
import { EMPTY_STATE } from './types';

/** The day every test of this tab pretends it is. */
export const HOY = '2026-12-18';

export const persona = (id: string, nombre: string, area: string, extra: Partial<Persona> = {}): Persona => ({
  id,
  nombre,
  area,
  contacto: '',
  responsableEstudio: false,
  ...extra,
});

export const tarea = (id: string, extra: Partial<Tarea> = {}): Tarea => ({
  id,
  titulo: `Tarea ${id}`,
  sobre: 'Administrativo',
  area: 'Estudios',
  responsableId: null,
  fecha: null,
  estado: 'pendiente',
  nota: '',
  entregado: '',
  propuesta: false,
  clave: null,
  estadoDesde: HOY,
  ...extra,
});

export const conTareas = (tareas: Tarea[], extra: Partial<GestionState> = {}): GestionState => ({ ...EMPTY_STATE, tareas, ...extra });

/** The sample tender as of `HOY`. */
export const ejemplo = (): GestionState => ejemploGestion(HOY);

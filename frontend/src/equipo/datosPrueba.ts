import { HOY, conTareas, persona, tarea } from '../gestion/testData';
import type { Persona, Tarea } from '../gestion/types';
import type { ProyectoDatos } from './carga';
import { personaVacia, type PersonaDirectorio } from './types';

export { HOY };

export const dir = (id: string, nombre: string, extra: Partial<PersonaDirectorio> = {}): PersonaDirectorio => ({ ...personaVacia(id), nombre, ...extra });

export const contratista = (id: string, nombre: string, hasta: string | null, extra: Partial<PersonaDirectorio> = {}): PersonaDirectorio =>
  dir(id, nombre, { tipo: 'contratista', empresa: `${nombre} SpA`, contratoDesde: '2026-01-01', contratoHasta: hasta, ...extra });

export const proyecto = (projectId: string, nombre: string, equipo: Persona[], tareas: Tarea[]): ProyectoDatos => ({
  projectId,
  nombre,
  state: conTareas(tareas, { equipo }),
});

export { persona, tarea };

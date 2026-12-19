import { formatDay, type Day } from '../gestion/dates';
import { plural } from '../lib/format';
import type { Aviso, EquipoState, PersonaDirectorio } from './types';

/** Pure changes of the directory. Each returns a new state; one that does not apply returns the same one. */

export function addPersona(state: EquipoState, persona: PersonaDirectorio): EquipoState {
  return { ...state, personas: [...state.personas, persona] };
}

export function updatePersona(state: EquipoState, persona: PersonaDirectorio): EquipoState {
  if (!state.personas.some((item) => item.id === persona.id)) return state;
  return { ...state, personas: state.personas.map((item) => (item.id === persona.id ? persona : item)) };
}

/** Removes a person with their record of notices, and forgets them as «quién soy» if they were. */
export function removePersona(state: EquipoState, id: string): EquipoState {
  if (!state.personas.some((item) => item.id === id)) return state;
  const avisos = { ...state.avisos };
  delete avisos[id];
  return { personas: state.personas.filter((item) => item.id !== id), yoId: state.yoId === id ? null : state.yoId, avisos };
}

export function setYo(state: EquipoState, id: string | null): EquipoState {
  if (state.yoId === id) return state;
  return { ...state, yoId: id === null || state.personas.some((item) => item.id === id) ? id : state.yoId };
}

/** Remembers that a person was notified today about this many tasks. */
export function registrarAviso(state: EquipoState, id: string, fecha: Day, tareas: number): EquipoState {
  return { ...state, avisos: { ...state.avisos, [id]: { fecha, tareas } } };
}

/** A rate written the way it is read: «$12.000 por hora», «3,5 UF por obra». */
export function textoTarifa(tarifa: number | null, unidad: string): string {
  if (tarifa === null) return 'Sin tarifa';
  const [moneda, ...resto] = unidad.split(' ');
  const numero = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(tarifa);
  const sufijo = resto.join(' ');
  if (moneda === 'CLP') return `$${numero}${sufijo ? ` ${sufijo}` : ''}`;
  if (moneda === 'UF') return `${numero} UF${sufijo ? ` ${sufijo}` : ''}`;
  return unidad === '' ? numero : `${numero} ${unidad}`;
}

/** «Último aviso: 18-12-2026, 3 tareas» or «Sin avisar». */
export function textoUltimoAviso(aviso: Aviso | undefined): string {
  return aviso ? `Último aviso: ${formatDay(aviso.fecha)}, ${plural(aviso.tareas, 'tarea', 'tareas')}` : 'Sin avisar';
}

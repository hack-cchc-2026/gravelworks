import { personKey } from '../cartera/team';
import { newId as newGestionId } from '../gestion/model';
import type { GestionState, Persona } from '../gestion/types';
import { contactoDe } from './migracion';
import type { PersonaDirectorio } from './types';

/** The person of a project team that is a person of the directory. Nobody is marked as the one who studies the tender. */
export function personaDeProyecto(persona: PersonaDirectorio, id: string): Persona {
  return { id, nombre: persona.nombre, area: persona.area, contacto: contactoDe(persona), responsableEstudio: false, directorioId: persona.id };
}

const yaEstaEnElEquipo = (equipo: readonly Persona[], persona: PersonaDirectorio): boolean =>
  equipo.some((item) => item.directorioId === persona.id || personKey(item.nombre) === personKey(persona.nombre));

/** The people of the directory who can still join the team of a project. */
export function disponiblesParaElEquipo(equipo: readonly Persona[], directorio: readonly PersonaDirectorio[]): PersonaDirectorio[] {
  return directorio.filter((persona) => persona.activo && !yaEstaEnElEquipo(equipo, persona));
}

/** Adds people of the directory to the team of a project. Someone already in the team is not added twice. */
export function agregarAlProyecto(state: GestionState, personas: readonly PersonaDirectorio[], makeId: () => string = () => newGestionId('persona')): GestionState {
  const nuevas: Persona[] = [];
  for (const persona of personas) {
    if (yaEstaEnElEquipo([...state.equipo, ...nuevas], persona)) continue;
    nuevas.push(personaDeProyecto(persona, makeId()));
  }
  return nuevas.length === 0 ? state : { ...state, equipo: [...state.equipo, ...nuevas] };
}

/** Carries the name, the area and the contact of a person of the directory to the team members linked to it. */
export function actualizarEnProyecto(state: GestionState, persona: PersonaDirectorio): GestionState {
  let touched = false;
  const equipo = state.equipo.map((item) => {
    if (item.directorioId !== persona.id) return item;
    const next: Persona = { ...item, nombre: persona.nombre, area: persona.area, contacto: contactoDe(persona) };
    if (next.nombre === item.nombre && next.area === item.area && next.contacto === item.contacto) return item;
    touched = true;
    return next;
  });
  return touched ? { ...state, equipo } : state;
}

import { personKey } from '../cartera/team';
import type { Persona } from '../gestion/types';
import { personaVacia, type PersonaDirectorio } from './types';

/** The email and the phone inside a free «contacto» text; whatever is left over is kept as a note. */
export function separarContacto(contacto: string): { correo: string; telefono: string; notas: string } {
  const text = contacto.trim();
  const correo = /[^\s,;/<>()]+@[^\s,;/<>()]+/.exec(text)?.[0] ?? '';
  const rest = text.replace(correo, '').replace(/^[\s,;/-]+|[\s,;/-]+$/g, '').trim();
  const isPhone = /^[+\d][\d\s()-]{5,}$/.test(rest);
  return { correo, telefono: isPhone ? rest : '', notas: isPhone ? '' : rest };
}

/** The contact line a project team shows for a person of the directory: the email, or else the phone. */
export const contactoDe = (persona: Pick<PersonaDirectorio, 'correo' | 'telefono'>): string => persona.correo.trim() || persona.telefono.trim();

/** The person of the directory a person of a project team is: by link first, then by name. */
export function directorioDe(persona: Persona, directorio: readonly PersonaDirectorio[]): PersonaDirectorio | undefined {
  if (persona.directorioId !== undefined) {
    const linked = directorio.find((item) => item.id === persona.directorioId);
    if (linked) return linked;
  }
  const key = personKey(persona.nombre);
  return directorio.find((item) => personKey(item.nombre) === key);
}

export type ProyectoEquipo = { projectId: string; equipo: Persona[] };

export type ResultadoMigracion = {
  personas: PersonaDirectorio[];
  proyectos: ProyectoEquipo[];
  /** People that were not in the directory and are now. */
  creadas: number;
  /** Ids of the projects whose team got a link. */
  proyectosCambiados: string[];
  /** The directory has people or data it did not have. */
  directorioCambio: boolean;
  /** `false` when running it again would change nothing. */
  cambio: boolean;
};

/**
 * Links every person of every project team to a person of the directory, creating the directory person when there is
 * none (the same name, ignoring case and accents, is the same person). Nothing of the project is lost: the name, the
 * area and the contact stay as they are, and what the directory lacks (email, phone, area) is filled from them.
 * Running it again gives the same result.
 */
export function migrarEquipos(directorio: readonly PersonaDirectorio[], proyectos: readonly ProyectoEquipo[], makeId: () => string): ResultadoMigracion {
  let personas = [...directorio];
  let creadas = 0;
  let cambio = false;
  let directorioCambio = false;
  const proyectosCambiados: string[] = [];

  const nuevos = proyectos.map((proyecto): ProyectoEquipo => {
    let touched = false;
    const equipo = proyecto.equipo.map((persona): Persona => {
      const found = directorioDe(persona, personas);
      if (found) {
        if (persona.directorioId === found.id) return persona;
        // Newly linked. The directory keeps what it has; only what is empty is filled from the project.
        const { correo, telefono, notas } = separarContacto(persona.contacto);
        const filled: PersonaDirectorio = {
          ...found,
          correo: found.correo === '' ? correo : found.correo,
          telefono: found.telefono === '' ? telefono : found.telefono,
          notas: found.notas === '' ? notas : found.notas,
          area: found.area === '' ? persona.area : found.area,
        };
        if (filled.correo !== found.correo || filled.telefono !== found.telefono || filled.notas !== found.notas || filled.area !== found.area) {
          personas = personas.map((item) => (item.id === found.id ? filled : item));
          directorioCambio = true;
          cambio = true;
        }
        touched = true;
        return { ...persona, directorioId: found.id };
      }
      const created: PersonaDirectorio = { ...personaVacia(makeId()), nombre: persona.nombre.trim(), area: persona.area, ...separarContacto(persona.contacto) };
      personas = [...personas, created];
      creadas += 1;
      directorioCambio = true;
      cambio = true;
      touched = true;
      return { ...persona, directorioId: created.id };
    });
    if (!touched) return proyecto;
    proyectosCambiados.push(proyecto.projectId);
    cambio = true;
    return { ...proyecto, equipo };
  });

  return { personas: directorioCambio ? personas : [...directorio], proyectos: nuevos, creadas, proyectosCambiados, directorioCambio, cambio };
}


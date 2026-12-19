import { personKey } from '../cartera/team';
import type { QuoteRequest } from '../cotizaciones/model';
import { separarContacto } from './migracion';
import { personaVacia, type PersonaDirectorio } from './types';

export type Invitado = { nombre: string; contacto: string; especialidad: string };

/**
 * The companies invited to the requests of a specialty (the contractors of Cotizaciones; the invited of a request of
 * materials are suppliers, not contractors). The same name is one company, even if it was invited twice.
 */
export function invitadosContratistas(solicitudes: readonly QuoteRequest[]): Invitado[] {
  const found = new Map<string, Invitado>();
  for (const solicitud of solicitudes) {
    if (solicitud.kind !== 'especialidad') continue;
    for (const invitee of solicitud.invitees) {
      const nombre = invitee.name.trim();
      if (nombre === '') continue;
      const key = personKey(nombre);
      const before = found.get(key);
      if (!before) found.set(key, { nombre, contacto: invitee.contact.trim(), especialidad: solicitud.name.trim() });
      else if (before.contacto === '' && invitee.contact.trim() !== '') found.set(key, { ...before, contacto: invitee.contact.trim() });
    }
  }
  return [...found.values()];
}

/** The invited companies the directory does not have yet, by name of person or of company. */
export function nuevosContratistas(directorio: readonly PersonaDirectorio[], invitados: readonly Invitado[]): Invitado[] {
  const known = new Set(directorio.flatMap((persona) => [personKey(persona.nombre), ...(persona.empresa.trim() === '' ? [] : [personKey(persona.empresa)])]));
  return invitados.filter((invitado) => !known.has(personKey(invitado.nombre)));
}

/** Adds the invited companies to the directory as contractors, with the contact and the specialty they were invited for. */
export function importarContratistas(directorio: readonly PersonaDirectorio[], invitados: readonly Invitado[], makeId: () => string): PersonaDirectorio[] {
  const nuevas = nuevosContratistas(directorio, invitados).map(
    (invitado): PersonaDirectorio => ({
      ...personaVacia(makeId()),
      nombre: invitado.nombre,
      empresa: invitado.nombre,
      especialidad: invitado.especialidad,
      tipo: 'contratista',
      ...separarContacto(invitado.contacto),
    }),
  );
  return nuevas.length === 0 ? [...directorio] : [...directorio, ...nuevas];
}

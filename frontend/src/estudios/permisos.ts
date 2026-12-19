import type { TipoOSinDefinir, TipoPermiso } from './tipos';
import { isPermiso } from './tipos';

/** One document of the file the municipality asks for. */
export type DocumentoPermiso = {
  id: string;
  nombre: string;
  /** The name is generic: it has to be checked against the OGUC in force before it is used in a real file. */
  revisar: boolean;
};

export const REVISAR_OGUC = 'Revisar contra la OGUC vigente';

const doc = (id: string, nombre: string, revisar = false): DocumentoPermiso => ({ id, nombre, revisar });

/**
 * The typical documents of each permit, to start from. Only the names the Dirección gave are written as the OGUC
 * writes them; every other one is a generic name marked «Revisar contra la OGUC vigente». Each project can edit its own
 * copy (add, rename, remove) and go back to this list.
 */
export const PLANTILLAS: Record<TipoPermiso, readonly DocumentoPermiso[]> = {
  'permiso-edificacion': [
    doc('solicitud', 'Solicitud firmada por el propietario y el arquitecto'),
    doc('cip', 'Certificado de informaciones previas'),
    doc('arquitectura', 'Planos de arquitectura'),
    doc('superficies', 'Cuadro de superficies'),
    doc('dominio', 'Documento que acredita el dominio del terreno', true),
    doc('representante', 'Documentos del propietario y de su representante', true),
    doc('calculo', 'Proyecto de cálculo estructural', true),
    doc('suelos', 'Estudio de mecánica de suelos', true),
    doc('especialidades', 'Proyectos de especialidades', true),
    doc('organismos', 'Informes de otros organismos', true),
    doc('derechos', 'Pago de derechos municipales', true),
  ],
  anteproyecto: [
    doc('solicitud', 'Solicitud de aprobación del anteproyecto', true),
    doc('cip', 'Certificado de informaciones previas', true),
    doc('arquitectura', 'Planos del anteproyecto', true),
    doc('superficies', 'Cuadro de superficies', true),
    doc('memoria', 'Memoria explicativa', true),
    doc('derechos', 'Pago de derechos municipales', true),
  ],
  'recepcion-final': [
    doc('solicitud', 'Solicitud de recepción final', true),
    doc('permiso', 'Copia del permiso de edificación y de sus planos', true),
    doc('modificaciones', 'Planos de las modificaciones durante la obra', true),
    doc('instalaciones', 'Certificados de las instalaciones', true),
    doc('inspeccion', 'Informe de la inspección técnica de obra', true),
    doc('derechos', 'Pago de derechos municipales', true),
  ],
};

/** The list a project works with: its own copy when it has one, or the template of its type. Empty for a type that is not a permit. */
export function documentosDe(tipo: TipoOSinDefinir, propia: readonly DocumentoPermiso[] | null): readonly DocumentoPermiso[] {
  if (propia) return propia;
  return isPermiso(tipo) ? PLANTILLAS[tipo] : [];
}

/** The ticked documents that are still in the list (one that was removed does not count). */
export function marcados(documentos: readonly DocumentoPermiso[], hechos: readonly string[]): number {
  const ids = new Set(documentos.map((item) => item.id));
  return new Set(hechos.filter((id) => ids.has(id))).size;
}

/** Whole percent of the list that is ticked; `null` while the list is empty, so there is nothing to measure. */
export function avancePermiso(documentos: readonly DocumentoPermiso[], hechos: readonly string[]): number | null {
  if (documentos.length === 0) return null;
  return Math.round((marcados(documentos, hechos) / documentos.length) * 100);
}

import { validarRut } from './rut';
import type { PersonaDirectorio } from './types';

export type PersonaValues = Omit<PersonaDirectorio, 'id'>;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ErroresPersona = Partial<Record<'nombre' | 'area' | 'correo' | 'empresa' | 'rutEmpresa' | 'tarifa' | 'tarifaUnidad' | 'contratoHasta', string>>;

/** What is wrong with a person of the directory; empty when it can be saved. A contractor needs a company. */
export function erroresDePersona(values: PersonaValues): ErroresPersona {
  const errors: ErroresPersona = {};
  if (values.nombre.trim() === '') errors.nombre = 'Falta el nombre.';
  if (values.area.trim() === '') errors.area = 'Falta el área.';
  if (values.correo.trim() !== '' && !CORREO.test(values.correo.trim())) errors.correo = 'Escribe un correo como nombre@empresa.cl.';
  if (values.tipo === 'contratista') {
    if (values.empresa.trim() === '') errors.empresa = 'Falta la empresa.';
    if (values.rutEmpresa.trim() !== '' && !validarRut(values.rutEmpresa)) errors.rutEmpresa = 'El RUT no es válido. Escríbelo como 76.123.456-0.';
    if (values.tarifa !== null && values.tarifaUnidad === '') errors.tarifaUnidad = 'Elige la unidad de la tarifa.';
    if (values.contratoDesde !== null && values.contratoHasta !== null && values.contratoHasta < values.contratoDesde) {
      errors.contratoHasta = 'El término no puede ser antes del inicio.';
    }
  }
  return errors;
}

import { persona, tarea } from '../gestion/testData';
import { entregable } from '../entregables/testData';
import { sampleRequest } from '../cotizaciones/testData';
import { EMPTY_STATE, type GestionState } from '../gestion/types';
import { emptyBoleta } from '../boleta/model';
import type { Snapshot } from './types';

/** A Wednesday: the week of the board runs from Monday 14 to Sunday 20 of December 2026. */
export const HOY = '2026-12-16';

export const ANA = persona('p-ana', 'Ana Rojas', 'Estudios');
export const LUIS = persona('p-luis', 'Luis Soto', 'Legal');

/** Gestión with a team and one task in each group, plus delivered and undated ones. */
export function gestionDePrueba(extra: Partial<GestionState> = {}): GestionState {
  return {
    ...EMPTY_STATE,
    fechas: { ...EMPTY_STATE.fechas, cierre: '2026-12-28', consultas: '2026-12-10', visita: '2026-12-17' },
    boletas: [{ ...emptyBoleta(), id: 'boleta:1', estado: 'emitida', emision: '2026-12-20', duracion: 30 }],
    equipo: [ANA, LUIS],
    tareas: [
      tarea('t-vencida', { titulo: 'Balance', responsableId: 'p-ana', fecha: '2026-12-14', estado: 'en-curso' }),
      tarea('t-hoy', { titulo: 'Programa de obra', responsableId: 'p-luis', fecha: HOY }),
      tarea('t-semana', { titulo: 'Currículums', responsableId: 'p-ana', fecha: '2026-12-18' }),
      tarea('t-domingo', { titulo: 'Declaraciones', responsableId: null, fecha: '2026-12-20' }),
      tarea('t-adelante', { titulo: 'Revisión final', responsableId: 'p-luis', fecha: '2026-12-21' }),
      tarea('t-sin', { titulo: 'Archivo', responsableId: 'p-ana', fecha: null }),
      tarea('t-entregada', { titulo: 'Boleta', responsableId: 'p-ana', fecha: '2026-12-10', estado: 'entregada', entregado: 'boleta.pdf' }),
    ],
    ...extra,
  };
}

export function snapshotDePrueba(id = 'p1', name = 'Edificio Norte', extra: Partial<Snapshot> = {}): Snapshot {
  return { project: { id, name }, gestion: gestionDePrueba(), entregables: null, cotizaciones: null, ...extra };
}

export { entregable, sampleRequest };

import { addDays, type Day } from './dates';
import { newId } from './model';
import type { Clave, GestionState, Sobre, Tarea } from './types';

/** One typical task of a tender, due `diasAntes` days before the cierre. */
export type PlantillaItem = {
  clave: Clave;
  titulo: string;
  sobre: Sobre;
  area: string;
  diasAntes: number;
  nota: string;
};

/** The typical tasks. The boleta has two: ask the bank, and have it in hand. */
export const PLANTILLA: readonly PlantillaItem[] = [
  { clave: 'boleta-pedir', titulo: 'Pedir la boleta de garantía al banco', sobre: 'Administrativo', area: 'Contabilidad y finanzas', diasAntes: 10, nota: 'Monto y vigencia según las bases.' },
  { clave: 'boleta-tener', titulo: 'Tener la boleta de garantía', sobre: 'Administrativo', area: 'Contabilidad y finanzas', diasAntes: 3, nota: '' },
  { clave: 'balance', titulo: 'Balance y estado de resultados', sobre: 'Administrativo', area: 'Contabilidad y finanzas', diasAntes: 7, nota: 'Auditado, si las bases lo piden.' },
  { clave: 'curriculums', titulo: 'Currículums y certificados del equipo', sobre: 'Técnico', area: 'Recursos humanos', diasAntes: 7, nota: '' },
  { clave: 'experiencia', titulo: 'Certificados de experiencia de obras similares', sobre: 'Técnico', area: 'Oficina técnica', diasAntes: 7, nota: '' },
  { clave: 'programa', titulo: 'Programa de obra', sobre: 'Técnico', area: 'Oficina técnica', diasAntes: 5, nota: '' },
  { clave: 'itemizado', titulo: 'Itemizado valorizado y presupuesto', sobre: 'Económico', area: 'Estudios', diasAntes: 3, nota: '' },
  { clave: 'flujo', titulo: 'Flujo de caja', sobre: 'Económico', area: 'Contabilidad y finanzas', diasAntes: 3, nota: '' },
  { clave: 'declaraciones', titulo: 'Declaraciones juradas', sobre: 'Administrativo', area: 'Legal', diasAntes: 5, nota: '' },
  { clave: 'revision', titulo: 'Revisión final y armado de sobres', sobre: 'Interno', area: 'Estudios', diasAntes: 1, nota: '' },
];

/** A typical task with its date worked out, before the person accepts it. */
export type Propuesta = PlantillaItem & {
  fecha: Day;
  /** The template item was already created in this project. */
  yaCreada: boolean;
};

/** The template counted backwards from the cierre. Items already created are marked, not repeated. */
export function proponer(cierre: Day, tareas: readonly Tarea[]): Propuesta[] {
  const existentes = new Set(tareas.map((tarea) => tarea.clave).filter((clave): clave is Clave => clave !== null));
  return PLANTILLA.map((item) => ({ ...item, fecha: addDays(cierre, -item.diasAntes), yaCreada: existentes.has(item.clave) }));
}

/**
 * Creates the chosen tasks, marked as proposals. Each one goes to the first person of its area, if there is one,
 * and starts as «pendiente» today. A key that already exists is skipped.
 */
export function crearDesdePlantilla(state: GestionState, elegidas: readonly { clave: Clave; fecha: Day }[], today: Day): GestionState {
  const existentes = new Set(state.tareas.map((tarea) => tarea.clave));
  const nuevas: Tarea[] = [];
  for (const { clave, fecha } of elegidas) {
    const item = PLANTILLA.find((candidate) => candidate.clave === clave);
    if (!item || existentes.has(clave)) continue;
    existentes.add(clave);
    nuevas.push({
      id: newId('tarea'),
      titulo: item.titulo,
      sobre: item.sobre,
      area: item.area,
      responsableId: state.equipo.find((persona) => persona.area === item.area)?.id ?? null,
      fecha,
      estado: 'pendiente',
      nota: item.nota,
      entregado: '',
      propuesta: true,
      clave,
      estadoDesde: today,
    });
  }
  return nuevas.length === 0 ? state : { ...state, tareas: [...state.tareas, ...nuevas] };
}

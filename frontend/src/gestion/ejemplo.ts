import { IS_MOCK } from '../api';
import { addDays, todayDay, type Day } from './dates';
import { ejemploBoleta } from '../boleta/ejemplo';
import type { GestionState, Persona, Tarea } from './types';

/**
 * Id of the sample building of the simulated app (`MOCK_SEED.buildingProjectId`). Written here, not imported,
 * so the simulation stays out of a production bundle; a test checks both are the same.
 */
export const EJEMPLO_PROJECT_ID = '5eed0000-0000-4000-8000-000000000002';

const persona = (id: string, nombre: string, area: string, responsableEstudio = false): Persona => ({ id, nombre, area, contacto: '', responsableEstudio });

/** Generic names by role: no real person appears in the sample. */
const EQUIPO: Persona[] = [
  persona('ej-estudios', 'Responsable del estudio', 'Estudios', true),
  persona('ej-tecnica', 'Responsable de oficina técnica', 'Oficina técnica'),
  persona('ej-compras', 'Responsable de adquisiciones', 'Adquisiciones'),
  persona('ej-contabilidad', 'Responsable de contabilidad', 'Contabilidad y finanzas'),
  persona('ej-legal', 'Responsable legal', 'Legal'),
  persona('ej-rrhh', 'Responsable de recursos humanos', 'Recursos humanos'),
];

type Base = Pick<Tarea, 'titulo' | 'sobre' | 'responsableId' | 'estado'> & Partial<Tarea> & { dias: number; desde?: number };

/**
 * The sample tender: closes in 15 days, with a team of six and ten tasks in different states. The boleta de seriedad is
 * issued, and an extension is waiting for the bank; the balance acknowledged receipt 3 days ago and has
 * not moved; one task is late, one is blocked and two are delivered.
 */
export function ejemploGestion(today: Day): GestionState {
  const area = (id: string) => EQUIPO.find((item) => item.id === id)?.area ?? '';
  const tarea = (n: number, base: Base): Tarea => {
    const { dias, desde, ...rest } = base;
    return {
      id: `ej-tarea-${n}`,
      area: base.responsableId ? area(base.responsableId) : '',
      fecha: addDays(today, dias),
      nota: '',
      entregado: '',
      propuesta: false,
      clave: null,
      estadoDesde: addDays(today, desde ?? 0),
      ...rest,
    };
  };

  const cierre = addDays(today, 15);
  return {
    fechas: {
      cierre,
      consultas: addDays(today, 4),
      respuestas: addDays(today, 7),
      visita: addDays(today, 1),
    },
    equipo: EQUIPO,
    boletas: [ejemploBoleta(today, cierre)],
    tareas: [
      tarea(1, { titulo: 'Pedir la boleta de garantía al banco', sobre: 'Administrativo', responsableId: 'ej-contabilidad', estado: 'entregada', dias: -7, desde: -7, clave: 'boleta-pedir', nota: 'Monto y vigencia según las bases.', entregado: 'Carta de solicitud al banco.pdf' }),
      tarea(2, { titulo: 'Tener la boleta de garantía', sobre: 'Administrativo', responsableId: 'ej-contabilidad', estado: 'pendiente', dias: 2, clave: 'boleta-tener', nota: 'A la espera de la extensión del banco.' }),
      tarea(3, { titulo: 'Balance y estado de resultados', sobre: 'Administrativo', responsableId: 'ej-contabilidad', estado: 'acuso', dias: 8, desde: -3, clave: 'balance', nota: 'Auditado, si las bases lo piden.' }),
      tarea(4, { titulo: 'Currículums y certificados del equipo', sobre: 'Técnico', responsableId: 'ej-rrhh', estado: 'solicitada', dias: 8, desde: -1, clave: 'curriculums' }),
      tarea(5, { titulo: 'Certificados de experiencia de obras similares', sobre: 'Técnico', responsableId: 'ej-tecnica', estado: 'en-curso', dias: 8, desde: -2, clave: 'experiencia' }),
      tarea(6, { titulo: 'Programa de obra', sobre: 'Técnico', responsableId: 'ej-tecnica', estado: 'en-curso', dias: 10, desde: -1, clave: 'programa' }),
      tarea(7, { titulo: 'Itemizado valorizado y presupuesto', sobre: 'Económico', responsableId: 'ej-estudios', estado: 'en-curso', dias: 12, clave: 'itemizado' }),
      tarea(8, { titulo: 'Flujo de caja', sobre: 'Económico', responsableId: 'ej-contabilidad', estado: 'bloqueada', dias: 12, desde: -1, clave: 'flujo', nota: 'Falta el presupuesto para armarlo.' }),
      tarea(9, { titulo: 'Declaraciones juradas', sobre: 'Administrativo', responsableId: 'ej-legal', estado: 'entregada', dias: 10, desde: -1, clave: 'declaraciones', entregado: 'Declaraciones juradas firmadas.pdf' }),
      tarea(10, { titulo: 'Cotizar subcontratos de instalaciones', sobre: 'Económico', responsableId: 'ej-compras', estado: 'solicitada', dias: -1, desde: -5 }),
    ],
  };
}

/** The sample for the simulated app only: its building project, and only while nothing was saved for it. */
export function sampleFor(projectId: string, enabled: boolean, today: Day = todayDay()): GestionState | null {
  return enabled && projectId === EJEMPLO_PROJECT_ID ? ejemploGestion(today) : null;
}

/** What the real store uses to fill a project with nothing saved. */
export function defaultSeed(projectId: string): GestionState | null {
  return sampleFor(projectId, IS_MOCK);
}

import { proximoVencimiento } from '../../boleta/model';
import { readBoletas } from '../../boleta/read';
import type { Boleta } from '../../gestion/types';
import { isDay, todayDay, type Day } from '../days';
import { asArray, asText, isRecord, readSaved, type ResumenSource } from './source';

/**
 * Gestión (`feat/gestion`, key `gw:gestion:<projectId>`): the dates of the tender, the team and its tasks.
 * Only what the summary and the team view need is kept; the shape is the one of `gestion/types.ts`.
 */
export const ESTADO_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  solicitada: 'Solicitada',
  acuso: 'Acusó recibo',
  'en-curso': 'En curso',
  entregada: 'Entregada',
  bloqueada: 'Bloqueada',
};

export type GestionPersona = { id: string; nombre: string; area: string };

export type GestionTarea = {
  id: string;
  titulo: string;
  area: string;
  responsableId: string | null;
  fecha: Day | null;
  /** «entregada» is the only state that means delivered: «acuso» (acknowledged receipt) is still open. */
  estado: string;
  entregado: string;
};

export type GestionFechas = {
  cierre: Day | null;
  consultas: Day | null;
  respuestas: Day | null;
  visita: Day | null;
  /** The earliest expiry of the boletas still in play (with their approved extensions). `null` while none is known. */
  boletaVence: Day | null;
};

export type GestionData = { fechas: GestionFechas; equipo: GestionPersona[]; tareas: GestionTarea[]; boletas: Boleta[] };

export const isEntregada = (tarea: Pick<GestionTarea, 'estado'>): boolean => tarea.estado === 'entregada';

const day = (value: unknown): Day | null => (isDay(value) ? value : null);

function readPersona(value: unknown): GestionPersona | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  return { id: value.id, nombre: asText(value.nombre).trim(), area: asText(value.area).trim() };
}

function readTarea(value: unknown): GestionTarea | null {
  if (!isRecord(value) || typeof value.id !== 'string') return null;
  return {
    id: value.id,
    titulo: asText(value.titulo).trim(),
    area: asText(value.area).trim(),
    responsableId: typeof value.responsableId === 'string' ? value.responsableId : null,
    fecha: day(value.fecha),
    estado: asText(value.estado) || 'pendiente',
    entregado: asText(value.entregado),
  };
}

/** What Gestión saved, cleaned. `null` when it is not an object with the dates, the team or the tasks of a project. */
export function parseGestion(data: unknown): GestionData | null {
  if (!isRecord(data) || (!Array.isArray(data.tareas) && !Array.isArray(data.equipo) && !isRecord(data.fechas))) return null;
  const fechas = isRecord(data.fechas) ? data.fechas : {};
  // Saved by an earlier version, the boleta of the key dates is read as the first of the list.
  const boletas = readBoletas(data.boletas, fechas.boleta);
  return {
    fechas: {
      cierre: day(fechas.cierre),
      consultas: day(fechas.consultas),
      respuestas: day(fechas.respuestas),
      visita: day(fechas.visita),
      boletaVence: proximoVencimiento(boletas),
    },
    equipo: asArray(data.equipo).map(readPersona).filter((persona): persona is GestionPersona => persona !== null),
    tareas: asArray(data.tareas).map(readTarea).filter((tarea): tarea is GestionTarea => tarea !== null),
    boletas,
  };
}

/** The name of whoever is in charge of a task: the person, or its area when nobody was chosen. `null` when neither. */
export function responsableOf(tarea: GestionTarea, equipo: readonly GestionPersona[]): string | null {
  const persona = equipo.find((item) => item.id === tarea.responsableId);
  return persona?.nombre || tarea.area || null;
}

/**
 * How the summary reaches Gestión. When its module is in the app (`src/gestion/`), the reads go through its own store,
 * which also shows the example of the sample projects, and the quick actions save with its own functions. Without it,
 * the reads fall back to the key in the browser and there is no writer, so the actions stay hidden.
 */
export interface GestionWriter {
  /** Marks the task as delivered, with the document or link that was delivered. `false` when Gestión refused it. */
  deliver(projectId: string, tareaId: string, entregado: string): boolean;
  /** Gives the task to a person of the same project, or to nobody with `null`. `false` when nothing changed. */
  reassign(projectId: string, tareaId: string, personaId: string | null): boolean;
}

export type GestionBridge = {
  /** The state as the module shows it, or `null` when the module is not there. */
  read(projectId: string): unknown;
  writer: GestionWriter | null;
};

type StoreModule = { getGestionStore?: () => { get(projectId: string): unknown; set(projectId: string, state: unknown): void } };
type ModelModule = {
  setEstado?: (state: unknown, id: string, estado: string, today: Day, entregado?: string) => unknown;
  updateTarea?: (state: unknown, id: string, patch: Record<string, unknown>, today: Day) => unknown;
};

// Vite resolves these at build time: without `src/gestion/` they are empty, and the summary works from the key alone.
const storeModules = import.meta.glob<StoreModule>('../../gestion/store.ts', { eager: true });
const modelModules = import.meta.glob<ModelModule>('../../gestion/model.ts', { eager: true });

function moduleBridge(): GestionBridge {
  const store = Object.values(storeModules)[0]?.getGestionStore?.();
  const model = Object.values(modelModules)[0];
  if (!store) return { read: () => null, writer: null };
  const { setEstado, updateTarea } = model ?? {};
  const change = (projectId: string, apply: (state: unknown) => unknown): boolean => {
    const current = store.get(projectId);
    const next = apply(current);
    // The model returns the same state when it refuses or when nothing changes.
    if (next === current) return false;
    store.set(projectId, next);
    return true;
  };
  return {
    read: (projectId) => store.get(projectId),
    writer:
      setEstado && updateTarea
        ? {
            deliver: (projectId, tareaId, entregado) => change(projectId, (state) => setEstado(state, tareaId, 'entregada', todayDay(), entregado)),
            reassign: (projectId, tareaId, personaId) => change(projectId, (state) => updateTarea(state, tareaId, { responsableId: personaId }, todayDay())),
          }
        : null,
  };
}

let activeBridge: GestionBridge | null = null;

export function getGestionBridge(): GestionBridge {
  activeBridge ??= moduleBridge();
  return activeBridge;
}

/** For tests: use another bridge, or `null` to go back to the default one. */
export function setGestionBridge(bridge: GestionBridge | null): void {
  activeBridge = bridge;
}

export const gestionSource: ResumenSource<GestionData> = {
  id: 'gestion',
  read(projectId) {
    const fromModule = parseGestion(getGestionBridge().read(projectId));
    return fromModule ?? parseGestion(readSaved('gw:gestion', projectId));
  },
};

import type { CotizacionesState } from '../cotizaciones/model';
import type { EntregablesState } from '../entregables/types';
import type { Day } from '../gestion/dates';
import type { Estado, GestionState, Tarea } from '../gestion/types';

export type ProjectRef = { id: string; name: string };

/** What the board knows of one project: Gestión, plus the deadlines of Entregables and Cotizaciones. */
export type Snapshot = {
  project: ProjectRef;
  gestion: GestionState;
  entregables: EntregablesState | null;
  cotizaciones: CotizacionesState | null;
};

/** A task of any project, with who is in charge written as a name (people are per project, names are not). */
export type TableroTask = {
  /** `<projectId>:<tareaId>`: a task id only repeats between projects. */
  key: string;
  projectId: string;
  projectName: string;
  tarea: Tarea;
  responsable: string | null;
};

export type EventKind = 'tarea' | 'cierre' | 'hito' | 'entregable' | 'cotizacion';

export type TableroEvent = {
  id: string;
  kind: EventKind;
  day: Day;
  title: string;
  projectId: string;
  projectName: string;
  /** Where the event leads inside the app. */
  to: string;
  /** Short lines for the detail: who, state, what it is. */
  lines: string[];
  /** A task delivered or a deliverable closed: it is shown, but not as something still to do. */
  done: boolean;
};

/** Filter value that matches the tasks nobody is in charge of. */
export const SIN_RESPONSABLE = '__sin-responsable';

export type Filtro = {
  /** Only what the person chosen as «yo» is in charge of. */
  mias: boolean;
  /** Empty means every project. */
  projectId: string;
  /** Empty means everyone; `SIN_RESPONSABLE` means nobody; otherwise the key of a name (see `personKey`). */
  persona: string;
  /** Tasks only. «abiertas» is everything not delivered. */
  estado: 'abiertas' | 'todas' | Estado;
};

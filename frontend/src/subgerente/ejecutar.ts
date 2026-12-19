import type { Day } from '../gestion/dates';
import { addTarea, newId, removeTarea } from '../gestion/model';
import { getPendientesStore } from '../pendientes/store';
import { cambiarGestion } from '../tablero/fuentes';
import {
  agregarAgenda,
  autonomiaEncendida,
  estaPendiente,
  seIntento,
  marcarDeshecha,
  quitarAgenda,
  registrarHecha,
  type AlmacenSubgerente,
  type Deshacer,
  type Hecha,
} from './estado';
import { TIPOS_AUTOMATICOS, type Accion } from './types';

/** Lo único que ejecutar toca fuera del agente. Se cambia en las pruebas. */
export type Dependencias = {
  abrir(url: string): void;
  copiar(texto: string): void;
  crearTarea(projectId: string, datos: { titulo: string; fecha: Day | null; nota: string }, hoy: Day): string | null;
  quitarTarea(projectId: string, tareaId: string): void;
  crearConsulta(projectId: string, texto: string): string | null;
  quitarConsulta(projectId: string, consultaId: string): void;
  ahora(): Date;
};

export function mailtoUrl({ para, asunto, cuerpo }: { para?: string; asunto: string; cuerpo: string }): string {
  return `mailto:${para ? encodeURIComponent(para).replace(/%40/g, '@') : ''}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

export const dependenciasReales: Dependencias = {
  abrir: (url) => {
    if (url.startsWith('mailto:')) window.location.href = url;
    else window.open(url, '_blank', 'noopener');
  },
  copiar: (texto) => {
    void navigator.clipboard?.writeText(texto);
  },
  crearTarea(projectId, datos, hoy) {
    const id = newId('tarea');
    const creada = cambiarGestion(projectId, (state) =>
      addTarea(state, { id, titulo: datos.titulo, sobre: 'Interno', area: '', responsableId: null, fecha: datos.fecha, estado: 'pendiente', nota: datos.nota, entregado: '', propuesta: false, clave: null, estadoDesde: hoy }),
    );
    return creada ? id : null;
  },
  quitarTarea: (projectId, tareaId) => void cambiarGestion(projectId, (state) => removeTarea(state, tareaId)),
  crearConsulta: (projectId, texto) => getPendientesStore().addCustom(projectId, texto),
  quitarConsulta: (projectId, consultaId) => getPendientesStore().removeCustom(projectId, consultaId),
  ahora: () => new Date(),
};

/** Lo que la persona editó del borrador antes de aprobar. */
export type Edicion = { asunto?: string; cuerpo?: string };

const textoCopiable = (asunto: string | undefined, cuerpo: string) => `${asunto ? `Asunto: ${asunto}\n\n` : ''}${cuerpo}`;

/** Hace lo que dice la acción, lo anota en el almacén y devuelve el registro. `null` si no pudo hacerlo. */
export function ejecutarAccion(accion: Accion, almacen: AlmacenSubgerente, deps: Dependencias, hoy: Day, modo: 'auto' | 'aprobada', edicion: Edicion = {}): Hecha | null {
  const { ejecutar } = accion;
  let deshacer: Deshacer | null = null;
  switch (ejecutar.tipo) {
    case 'link':
      deps.abrir(ejecutar.to);
      break;
    case 'mailto':
      deps.abrir(mailtoUrl({ para: ejecutar.para, asunto: edicion.asunto ?? ejecutar.asunto, cuerpo: edicion.cuerpo ?? ejecutar.cuerpo }));
      break;
    case 'copiar':
      deps.copiar(edicion.cuerpo === undefined ? ejecutar.texto : textoCopiable(edicion.asunto ?? accion.borrador?.asunto, edicion.cuerpo));
      break;
    case 'agendar': {
      const id = `agenda:${accion.id}`;
      almacen.update((estado) => agregarAgenda(estado, { id, titulo: ejecutar.titulo, dia: ejecutar.dia, descripcion: ejecutar.descripcion ?? '', proyecto: accion.proyecto }));
      deshacer = { tipo: 'agenda', id };
      break;
    }
    case 'crear-tarea': {
      const tareaId = deps.crearTarea(accion.proyecto.id, { titulo: ejecutar.titulo, fecha: ejecutar.fecha, nota: ejecutar.nota ?? '' }, hoy);
      if (tareaId === null) return null;
      deshacer = { tipo: 'tarea', projectId: accion.proyecto.id, tareaId };
      break;
    }
    case 'crear-consulta': {
      const consultaId = deps.crearConsulta(accion.proyecto.id, edicion.cuerpo ?? ejecutar.texto);
      if (consultaId === null) return null;
      deshacer = { tipo: 'consulta', projectId: accion.proyecto.id, consultaId };
      break;
    }
  }
  const hecha: Hecha = {
    id: accion.id,
    titulo: accion.titulo,
    porque: accion.porque,
    area: accion.area,
    agente: accion.agente,
    riesgo: accion.riesgo,
    proyecto: accion.proyecto,
    modo,
    en: deps.ahora().toISOString(),
    dia: hoy,
    deshacer,
    deshecha: false,
  };
  almacen.update((estado) => registrarHecha(estado, hecha));
  return hecha;
}

/** Vuelve atrás lo que se hizo. Un correo ya abierto o un texto copiado no se pueden deshacer: ahí solo se quita del registro. */
export function deshacerHecha(hecha: Hecha, almacen: AlmacenSubgerente, deps: Dependencias): void {
  const { deshacer } = hecha;
  if (deshacer?.tipo === 'agenda') almacen.update((estado) => quitarAgenda(estado, deshacer.id));
  else if (deshacer?.tipo === 'tarea') deps.quitarTarea(deshacer.projectId, deshacer.tareaId);
  else if (deshacer?.tipo === 'consulta') deps.quitarConsulta(deshacer.projectId, deshacer.consultaId);
  almacen.update((estado) => marcarDeshecha(estado, hecha.id));
}

/** Lo de bajo riesgo que se hace solo: solo lo que ocurre dentro de la app y se puede deshacer, con la autonomía encendida del área. */
export const sePuedeHacerSolo = (accion: Accion, almacen: AlmacenSubgerente, hoy: Day): boolean => {
  const estado = almacen.get();
  return accion.riesgo === 'bajo' && TIPOS_AUTOMATICOS.includes(accion.ejecutar.tipo) && autonomiaEncendida(estado, accion.area) && !seIntento(estado, accion.id) && estaPendiente(estado, accion.id, hoy);
};

/** Idempotente por id: una acción hecha (o deshecha) no se repite, aunque se llame dos veces o desde dos pestañas. */
export function autoEjecutar(acciones: readonly Accion[], almacen: AlmacenSubgerente, deps: Dependencias, hoy: Day): Hecha[] {
  const hechas: Hecha[] = [];
  for (const accion of acciones) {
    if (!sePuedeHacerSolo(accion, almacen, hoy)) continue;
    const hecha = ejecutarAccion(accion, almacen, deps, hoy, 'auto');
    if (hecha) hechas.push(hecha);
  }
  return hechas;
}

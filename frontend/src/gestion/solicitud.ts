import { formatDay, relativeDay, type Day } from './dates';
import { responsableDelEstudio } from './model';
import type { GestionState, Tarea } from './types';

/**
 * The text of an email asking someone for what a task needs. It is only copied: nothing is sent.
 * It says what is needed, for which envelope, by when, and to whom to return it.
 */
export function textoSolicitud(state: GestionState, tarea: Tarea, proyecto: string, today: Day): string {
  const para = state.equipo.find((persona) => persona.id === tarea.responsableId);
  const estudio = responsableDelEstudio(state.equipo);
  const devolver = estudio ? (estudio.contacto.trim() === '' ? estudio.nombre : `${estudio.nombre} (${estudio.contacto.trim()})`) : 'la persona que lleva el estudio';
  const nombreProyecto = proyecto.trim() === '' ? 'la licitación' : `la licitación «${proyecto.trim()}»`;

  const lineas = [
    `Asunto: ${tarea.titulo} para ${nombreProyecto}`,
    '',
    para ? `Hola ${para.nombre},` : 'Hola,',
    '',
    `Para ${nombreProyecto} necesitamos lo siguiente.`,
    '',
    `Qué se necesita: ${tarea.titulo}`,
    `Para el sobre: ${tarea.sobre}`,
    tarea.fecha === null ? 'Fecha límite: por confirmar' : `Fecha límite: ${formatDay(tarea.fecha)} (${relativeDay(today, tarea.fecha)})`,
  ];
  if (tarea.nota.trim() !== '') lineas.push(`Detalle: ${tarea.nota.trim()}`);
  lineas.push(
    '',
    `Por favor responde este correo cuando lo recibas, para saber que está en curso, y envía el documento a ${devolver}.`,
    '',
    'Gracias.',
  );
  return lineas.join('\n');
}

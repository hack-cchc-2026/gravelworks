import { addDays, formatDay, relativeDay, type Day } from '../gestion/dates';
import { ESTADO_LABEL } from '../gestion/types';
import { plazoDe, porFechaYProyecto, type TareaAsignada } from './carga';

export type ResumenPersona = {
  /** The person has nothing assigned and pending: there is nothing to send. */
  vacio: boolean;
  asunto: string;
  /** Plain text, for an email. */
  cuerpo: string;
  /** The same text with the titles in bold the way WhatsApp reads it (`*así*`). */
  whatsapp: string;
  total: number;
  vencidas: number;
  /** Due today or in the next six days. */
  semana: number;
  resto: number;
};

const plural = (count: number, singular: string, pluralForm: string) => `${count} ${count === 1 ? singular : pluralForm}`;

function linea({ tarea, proyecto }: TareaAsignada, today: Day): string {
  const fecha = tarea.fecha === null ? 'sin fecha' : `${formatDay(tarea.fecha)} (${relativeDay(today, tarea.fecha)})`;
  return `- ${tarea.titulo.trim() || 'Tarea sin título'} · ${proyecto.trim() || 'Proyecto sin nombre'} · ${fecha} · ${ESTADO_LABEL[tarea.estado]}`;
}

/**
 * The notice for one person: the tasks assigned to them and still pending, the late ones first, then the ones of this
 * week, then the rest. It only says what the tasks say: a delivered or proposed task is left out and nothing is made
 * up. Nothing is sent: the text is for the person to put in an email or a message.
 */
export function resumenParaPersona(nombre: string, tareas: readonly TareaAsignada[], today: Day): ResumenPersona {
  const saludo = `Hola ${nombre.trim() || 'equipo'},`;
  const abiertas = tareas.filter((item) => item.tarea.estado !== 'entregada' && !item.tarea.propuesta).sort(porFechaYProyecto);
  const vencidas = abiertas.filter((item) => plazoDe(item.tarea, today) === 'vencida');
  const semana = abiertas.filter((item) => ['hoy', 'semana'].includes(plazoDe(item.tarea, today)));
  const resto = abiertas.filter((item) => ['despues', 'sin-fecha'].includes(plazoDe(item.tarea, today)));

  if (abiertas.length === 0) {
    const texto = `${saludo}\n\nHoy no tienes tareas asignadas y pendientes.\n\nGracias.`;
    return { vacio: true, asunto: 'Tus tareas pendientes', cuerpo: texto, whatsapp: texto, total: 0, vencidas: 0, semana: 0, resto: 0 };
  }

  const grupos: { titulo: string; items: TareaAsignada[] }[] = [
    { titulo: 'Vencidas', items: vencidas },
    { titulo: 'Vencen esta semana (hoy y los próximos 6 días)', items: semana },
    { titulo: 'Otras pendientes', items: resto },
  ];
  const armar = (negrita: boolean): string => {
    const partes = [saludo, '', `Estas son las tareas que tienes asignadas y pendientes al ${formatDay(today)}: ${plural(abiertas.length, 'tarea', 'tareas')}.`];
    for (const grupo of grupos) {
      if (grupo.items.length === 0) continue;
      const encabezado = `${grupo.titulo} (${grupo.items.length})`;
      partes.push('', negrita ? `*${encabezado}*` : encabezado.toUpperCase(), ...grupo.items.map((item) => linea(item, today)));
    }
    partes.push('', 'Cuando avances, actualiza su estado en GravelWorks o responde este mensaje.', '', 'Gracias.');
    return partes.join('\n');
  };

  const asunto =
    vencidas.length > 0
      ? `Tus tareas pendientes: ${abiertas.length}, ${plural(vencidas.length, 'vencida', 'vencidas')}`
      : `Tus tareas pendientes: ${abiertas.length}`;
  return {
    vacio: false,
    asunto,
    cuerpo: armar(false),
    whatsapp: armar(true),
    total: abiertas.length,
    vencidas: vencidas.length,
    semana: semana.length,
    resto: resto.length,
  };
}

/** Above this many characters some email programs cut a `mailto:` link: the screen then suggests copying the text. */
export const MAILTO_LARGO = 1800;

/**
 * The link that opens the email program with the message ready. The subject and the body are percent-encoded
 * (a space is `%20`, never `+`) and the line breaks are the `%0D%0A` that email asks for.
 */
export function mailtoHref(correo: string, asunto: string, cuerpo: string): string {
  const para = encodeURIComponent(correo.trim()).replace(/%40/g, '@');
  const cuerpoCrlf = cuerpo.replace(/\r?\n/g, '\r\n');
  return `mailto:${para}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpoCrlf)}`;
}

// --- Calendar file (.ics) ---

const compact = (day: Day) => day.replace(/-/g, '');

/** A text value of an iCalendar line: backslash, semicolon, comma and line breaks are escaped. */
export function escaparIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** A line cut in pieces of at most 75 bytes, each next one starting with a space, as the format asks. */
export function plegarLinea(line: string): string[] {
  const encoder = new TextEncoder();
  const lines: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // The continuation lines start with a space that counts too.
    const limit = lines.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      lines.push(lines.length === 0 ? current : ` ${current}`);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  lines.push(lines.length === 0 ? current : ` ${current}`);
  return lines;
}

const stamp = (now: Date) => now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

/**
 * A calendar with one all-day event for each task with a date. A task without date has no day to put it on, so it is
 * left out; `null` when there is nothing to put in the calendar.
 */
export function icsParaPersona(nombre: string, tareas: readonly TareaAsignada[], now: Date): string | null {
  const conFecha = tareas.filter((item) => item.tarea.fecha !== null && item.tarea.estado !== 'entregada' && !item.tarea.propuesta).sort(porFechaYProyecto);
  if (conFecha.length === 0) return null;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GravelWorks//Equipo//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escaparIcs(`Tareas de ${nombre}`)}`];
  for (const { projectId, proyecto, tarea } of conFecha) {
    const fecha = tarea.fecha as Day;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${`${projectId}-${tarea.id}`.replace(/[^\w.-]/g, '-')}@gravelworks`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${compact(fecha)}`,
      `DTEND;VALUE=DATE:${compact(addDays(fecha, 1))}`,
      `SUMMARY:${escaparIcs(`${tarea.titulo.trim() || 'Tarea sin título'} (${proyecto.trim() || 'Proyecto'})`)}`,
      `DESCRIPTION:${escaparIcs(`Estado: ${ESTADO_LABEL[tarea.estado]}${tarea.nota.trim() ? `\n${tarea.nota.trim()}` : ''}`)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.flatMap(plegarLinea).join('\r\n')}\r\n`;
}

import { addDays } from '../gestion/dates';
import type { TableroEvent } from './types';

const CRLF = '\r\n';
const LIMITE = 75;

/** Text of an iCalendar value: backslash, semicolon, comma and line breaks are written as the format asks. */
export function escaparTexto(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

const bytes = (text: string) => new TextEncoder().encode(text).length;

/**
 * A content line cut in pieces of at most 75 octets (not characters), each continuation starting with one space.
 * A character is never split in the middle, so accents survive.
 */
export function plegarLinea(line: string): string[] {
  const parts: string[] = [];
  let current = '';
  let limit = LIMITE;
  for (const char of line) {
    if (bytes(current) + bytes(char) > limit) {
      parts.push(current);
      current = '';
      // The space of the continuation counts too.
      limit = LIMITE - 1;
    }
    current += char;
  }
  parts.push(current);
  return parts.map((part, index) => (index === 0 ? part : ` ${part}`));
}

const compact = (day: string) => day.replace(/-/g, '');

/** "20261219T133300Z". */
export function marcaDeTiempo(now: Date): string {
  return now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export type IcsOptions = {
  /** The moment of the export, written in every event (`DTSTAMP`). */
  now: Date;
  /** The name of the calendar when someone subscribes to the file. */
  nombre?: string;
};

/**
 * A calendar file (.ics) with one all-day event per date. The end of an all-day event is the next day, because the
 * format counts it as exclusive. Every event has its own `UID` (stable, so opening the file again updates instead of
 * duplicating) and lines end in CRLF.
 */
export function construirIcs(events: readonly TableroEvent[], { now, nombre = 'GravelWorks' }: IcsOptions): string {
  const stamp = marcaDeTiempo(now);
  const lines: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GravelWorks//Tablero//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escaparTexto(nombre)}`];
  for (const event of events) {
    const descripcion = [event.projectName, ...event.lines].filter((line) => line.trim() !== '').join('\n');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escaparTexto(event.id)}@gravelworks`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(event.day)}`,
      `DTEND;VALUE=DATE:${compact(addDays(event.day, 1))}`,
      `SUMMARY:${escaparTexto(`${event.title} (${event.projectName})`)}`,
      `DESCRIPTION:${escaparTexto(descripcion)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.flatMap(plegarLinea).join(CRLF) + CRLF;
}

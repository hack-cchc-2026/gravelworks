// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { construirIcs, escaparTexto, marcaDeTiempo, plegarLinea } from './ics';
import type { TableroEvent } from './types';

const NOW = new Date('2026-12-19T13:33:07.456Z');

const event = (extra: Partial<TableroEvent> = {}): TableroEvent => ({
  id: 'tarea:p1:t1',
  kind: 'tarea',
  day: '2026-12-19',
  title: 'Balance',
  projectId: 'p1',
  projectName: 'Edificio Norte',
  to: '/projects/p1/gestion',
  lines: ['Responsable: Ana Rojas', 'Estado: Pendiente'],
  done: false,
  ...extra,
});

describe('construirIcs', () => {
  it('is a calendar with CRLF line ends and one VEVENT per event', () => {
    const ics = construirIcs([event(), event({ id: 'otro', day: '2026-12-21' })], { now: NOW });
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics.match(/END:VEVENT/g)).toHaveLength(2);
  });

  it('writes an all-day event: the start is the day and the end is the next day', () => {
    const ics = construirIcs([event({ day: '2026-12-31' })], { now: NOW });
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n');
    expect(ics).not.toMatch(/DTSTART[^:]*:\d{8}T/);
  });

  it('gives every event a UID and the moment of the export', () => {
    const ics = construirIcs([event(), event({ id: 'otro' })], { now: NOW });
    expect(ics.match(/^UID:.+@gravelworks$/gm)).toEqual(['UID:tarea:p1:t1@gravelworks', 'UID:otro@gravelworks']);
    expect(ics.match(/^DTSTAMP:20261219T133307Z$/gm)).toHaveLength(2);
  });

  it('escapes what the format reserves in the summary and the description', () => {
    const ics = construirIcs([event({ title: 'Balance, sello; y \\ firma\nsegunda línea', lines: ['uno, dos'] })], { now: NOW });
    expect(ics).toContain('SUMMARY:Balance\\, sello\\; y \\\\ firma\\nsegunda línea (Edificio Norte)\r\n');
    expect(ics).toContain('DESCRIPTION:Edificio Norte\\nuno\\, dos\r\n');
  });

  it('folds long lines at 75 octets, and unfolding gives the original text back', () => {
    const title = 'Informe técnico de la propuesta con ñandúes, árboles y más palabras para pasar el límite de la línea';
    const ics = construirIcs([event({ title })], { now: NOW });
    const lines = ics.split('\r\n');
    expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(`SUMMARY:${escaparTexto(title)} (Edificio Norte)`);
  });

  it('is valid with no events', () => {
    expect(construirIcs([], { now: NOW })).not.toContain('VEVENT');
  });
});

describe('helpers', () => {
  it('never splits a multi-byte character', () => {
    const parts = plegarLinea(`X:${'ñ'.repeat(80)}`);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map((part, index) => (index === 0 ? part : part.slice(1))).join('')).toBe(`X:${'ñ'.repeat(80)}`);
    expect(parts.every((part) => new TextEncoder().encode(part).length <= 75)).toBe(true);
  });

  it('writes the stamp in UTC without separators or milliseconds', () => {
    expect(marcaDeTiempo(NOW)).toBe('20261219T133307Z');
  });
});

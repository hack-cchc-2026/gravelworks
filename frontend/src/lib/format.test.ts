import { describe, expect, it } from 'vitest';
import { formatDate, plural } from './format';

describe('formatDate', () => {
  // Midday UTC is the same calendar day in every time zone from Chile to Europe, so these pass anywhere.
  it('writes day, short month and year in Spanish', () => {
    expect(formatDate('2026-12-18T12:00:00Z')).toBe('18 dic 2026');
    expect(formatDate('2026-03-05T12:00:00Z')).toBe('5 mar 2026');
  });

  it('drops the dots Intl may add after an abbreviated month', () => {
    expect(formatDate('2026-09-05T12:00:00Z')).not.toContain('.');
    expect(formatDate('2026-01-15T12:00:00Z')).not.toContain('.');
  });

  it('gives an empty text for an invalid or empty date, never "Invalid Date"', () => {
    expect(formatDate('')).toBe('');
    expect(formatDate('no es una fecha')).toBe('');
    expect(formatDate('2026-13-45')).toBe('');
  });

  // Bug probe: a date without time is read as UTC midnight, so west of Greenwich (Chile, UTC-3/-4)
  // it shows the day before. It cannot be asserted without fixing the time zone, so it stays as a note.
  it.todo('formatDate("2026-12-18") should say 18 dic 2026 in a time zone behind UTC (shows 17 dic in Chile)');
});

describe('plural', () => {
  it('uses the singular only for exactly one', () => {
    expect(plural(1, 'hoja', 'hojas')).toBe('1 hoja');
    expect(plural(3, 'hoja', 'hojas')).toBe('3 hojas');
  });

  it('uses the plural for zero, as Spanish does', () => {
    expect(plural(0, 'hoja', 'hojas')).toBe('0 hojas');
  });

  it('does not group the count and keeps irregular plurals as given', () => {
    expect(plural(1200, 'partida', 'partidas')).toBe('1200 partidas');
    expect(plural(2, 'versión', 'versiones')).toBe('2 versiones');
  });
});

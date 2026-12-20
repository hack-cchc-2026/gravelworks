// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { formatDate, plural } from './format';

// Chile is behind UTC: the zone where a date with no time used to show the day before.
// Runs before the imports, so the formatters are built in that zone whatever the machine uses.
vi.hoisted(() => {
  vi.stubEnv('TZ', 'America/Santiago');
});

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

  it('a date with no time is the calendar day it says, in any time zone', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).not.toBe(0); // the zone above is in force
    expect(formatDate('2026-12-18')).toBe('18 dic 2026');
    expect(formatDate('2026-01-01')).toBe('1 ene 2026');
    expect(formatDate('2026-03-31')).toBe('31 mar 2026');
    expect(formatDate('2024-02-29')).toBe('29 feb 2024');
  });

  it('a moment shows the local day: just after midnight in Chile is still the same day there', () => {
    expect(formatDate('2026-12-18T12:00:00Z')).toBe('18 dic 2026');
    // 02:00 UTC of the 19th is 23:00 of the 18th in Santiago (UTC-3 in summer).
    expect(formatDate('2026-12-19T02:00:00Z')).toBe('18 dic 2026');
  });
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

// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatDay, isDay, todayOf } from './dates';

describe('dates', () => {
  it('adds and subtracts days across months and years', () => {
    expect(addDays('2026-12-18', 5)).toBe('2026-12-23');
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-01-17', -15)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('counts whole days, negative when the second day is earlier', () => {
    expect(daysBetween('2026-12-18', '2026-12-23')).toBe(5);
    expect(daysBetween('2026-12-23', '2026-12-18')).toBe(-5);
    expect(daysBetween('2026-12-18', '2026-12-18')).toBe(0);
    // Across the change of hour in Chile: still whole days.
    expect(daysBetween('2026-09-01', '2026-10-01')).toBe(30);
  });

  it('knows a real day from one that is not', () => {
    expect(isDay('2026-12-18')).toBe(true);
    expect(isDay('2026-02-31')).toBe(false);
    expect(isDay('18-12-2026')).toBe(false);
    expect(isDay(null)).toBe(false);
  });

  it('writes today in the local calendar', () => {
    expect(todayOf(new Date(2026, 11, 8, 23, 59))).toBe('2026-12-08');
  });

  it('formats a day, and nothing for one that is not', () => {
    expect(formatDay('2026-12-18')).toBe('18 dic 2026');
    expect(formatDay('')).toBe('');
  });
});

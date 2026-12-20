// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { addDays, diffDays, formatDay, isDay, relativeDay, todayDay } from './dates';

describe('dates', () => {
  it('adds and counts calendar days across months, years and leap days', () => {
    expect(addDays('2026-12-18', 15)).toBe('2027-01-02');
    expect(addDays('2026-12-18', -18)).toBe('2026-11-30');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(diffDays('2026-12-18', '2027-01-02')).toBe(15);
    expect(diffDays('2027-01-02', '2026-12-18')).toBe(-15);
    expect(diffDays('2026-12-18', '2026-12-18')).toBe(0);
  });

  it('does not move with the clock change of a month', () => {
    // Chile changes the clock in April and September: a day is still one day.
    expect(diffDays('2026-09-01', '2026-10-01')).toBe(30);
    expect(addDays('2026-04-04', 1)).toBe('2026-04-05');
  });

  it('writes dates as dd-mm-aaaa and nothing for a missing or invalid one', () => {
    expect(formatDay('2026-12-08')).toBe('08-12-2026');
    expect(formatDay(null)).toBe('');
    expect(formatDay('2026-02-31')).toBe('');
    expect(formatDay('hoy')).toBe('');
  });

  it('validates days', () => {
    expect(isDay('2026-12-18')).toBe(true);
    expect(isDay('2026-13-01')).toBe(false);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay(20261218)).toBe(false);
  });

  it('reads today in the local calendar', () => {
    expect(todayDay(new Date(2026, 11, 8, 23, 59))).toBe('2026-12-08');
    expect(todayDay(new Date(2026, 0, 1, 0, 0))).toBe('2026-01-01');
  });

  it('says how far a day is', () => {
    expect(relativeDay('2026-12-18', '2026-12-18')).toBe('hoy');
    expect(relativeDay('2026-12-18', '2026-12-19')).toBe('mañana');
    expect(relativeDay('2026-12-18', '2026-12-17')).toBe('ayer');
    expect(relativeDay('2026-12-18', '2026-12-21')).toBe('en 3 días');
    expect(relativeDay('2026-12-18', '2026-12-10')).toBe('hace 8 días');
  });
});

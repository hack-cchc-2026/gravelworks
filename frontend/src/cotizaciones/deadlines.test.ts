// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { checkDeadlines, planDeadlines } from './deadlines';

describe('planDeadlines', () => {
  it('counts back from the close: confirmation 5 days from today, quotes 15 days before the close, the rest to review', () => {
    expect(planDeadlines('2027-01-17', '2026-12-18')).toEqual({
      confirmBy: '2026-12-23',
      responseDeadline: '2027-01-02',
      reviewDays: 15,
      warning: null,
    });
  });

  it('keeps the order when the close is near: it shrinks the review and says so', () => {
    const plan = planDeadlines('2026-12-28', '2026-12-18');
    expect(plan.confirmBy).toBe('2026-12-23');
    // 15 days before the close is before the confirmation: the quotes come right after it.
    expect(plan.responseDeadline).toBe('2026-12-23');
    expect(plan.reviewDays).toBe(5);
    expect(plan.warning).toMatch(/solo hay 5 días/);
  });

  it('never puts a date after the close', () => {
    const plan = planDeadlines('2026-12-20', '2026-12-18');
    expect(plan).toMatchObject({ confirmBy: '2026-12-20', responseDeadline: '2026-12-20', reviewDays: 0 });
    expect(plan.warning).not.toBeNull();
  });

  it('says so when the close already passed', () => {
    expect(planDeadlines('2026-12-01', '2026-12-18').warning).toBe('La fecha de cierre ya pasó.');
  });
});

describe('checkDeadlines', () => {
  it('accepts dates in order', () => {
    expect(checkDeadlines({ closingDate: '2027-01-17', confirmBy: '2026-12-23', responseDeadline: '2027-01-02' })).toEqual({});
  });

  it('asks for the dates that are missing', () => {
    expect(Object.keys(checkDeadlines({ closingDate: '', confirmBy: '', responseDeadline: '' }))).toEqual(['closingDate', 'confirmBy', 'responseDeadline']);
  });

  it('rejects dates that contradict each other', () => {
    expect(checkDeadlines({ closingDate: '2027-01-17', confirmBy: '2026-12-23', responseDeadline: '2027-02-01' }).responseDeadline).toMatch(/posterior al cierre/);
    expect(checkDeadlines({ closingDate: '2027-01-17', confirmBy: '2027-01-05', responseDeadline: '2027-01-02' }).confirmBy).toMatch(/posterior a la fecha límite/);
  });
});

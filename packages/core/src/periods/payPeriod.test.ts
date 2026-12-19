import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  inclusiveDaysRemaining,
  payPeriod,
  PeriodError,
  todayIso,
} from './payPeriod';

describe('dates', () => {
  it('переходит через конец месяца и високосный день', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
    expect(daysBetween('2026-12-10', '2026-12-15')).toBe(5);
    expect(inclusiveDaysRemaining('2026-12-15', '2026-12-15')).toBe(1);
    expect(inclusiveDaysRemaining('2026-12-16', '2026-12-15')).toBe(0);
  });

  it('берёт локальный календарный день, а не UTC', () => {
    expect(todayIso(new Date(2026, 11, 15, 23, 30))).toBe('2026-12-15');
  });
});

describe('payPeriod', () => {
  const cycle = { payday: 10, delayBufferDays: 2 };

  it('считает цикл от последней зарплаты до следующей плюс запас', () => {
    expect(payPeriod('2026-12-15', cycle)).toEqual({
      start: '2026-12-10',
      endExclusive: '2027-01-10',
      horizon: '2027-01-12',
      mode: 'paycycle',
    });
  });

  it('в день зарплаты начинает новый цикл', () => {
    expect(payPeriod('2026-12-10', cycle).start).toBe('2026-12-10');
    expect(payPeriod('2026-12-09', cycle)).toMatchObject({
      start: '2026-11-10',
      endExclusive: '2026-12-10',
      horizon: '2026-12-12',
    });
  });

  it('в коротком месяце ставит зарплату на последний день', () => {
    expect(payPeriod('2026-02-15', { payday: 31, delayBufferDays: 2 })).toEqual({
      start: '2026-01-31',
      endExclusive: '2026-02-28',
      horizon: '2026-03-02',
      mode: 'paycycle',
    });
    expect(payPeriod('2026-02-28', { payday: 31, delayBufferDays: 2 })).toMatchObject({
      start: '2026-02-28',
      endExclusive: '2026-03-31',
      horizon: '2026-04-02',
    });
  });

  it('без дня зарплаты падает на календарный месяц', () => {
    expect(payPeriod('2026-12-15', null)).toEqual({
      start: '2026-12-01',
      endExclusive: '2027-01-01',
      horizon: '2026-12-31',
      mode: 'calendar',
    });
  });

  it('не принимает битую дату и день зарплаты', () => {
    expect(() => payPeriod('2026-02-31', cycle)).toThrow(PeriodError);
    expect(() => payPeriod('2026-12-15', { payday: 0, delayBufferDays: 0 })).toThrow(PeriodError);
    expect(() => payPeriod('2026-12-15', { payday: 10, delayBufferDays: -1 })).toThrow(PeriodError);
  });
});

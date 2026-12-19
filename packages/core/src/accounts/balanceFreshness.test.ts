import { describe, expect, it } from 'vitest';
import { anyOutdated, balanceFreshness } from './balanceFreshness';

const today = '2026-03-10';

describe('balanceFreshness', () => {
  it('сегодня — свежий', () => {
    expect(balanceFreshness('2026-03-10', today)).toEqual({
      level: 'fresh',
      daysAgo: 0,
      outdated: false,
    });
  });

  it('1–2 дня — возможно не актуален, но расчёты ещё без пометки', () => {
    expect(balanceFreshness('2026-03-09', today)).toMatchObject({
      level: 'maybe',
      daysAgo: 1,
      outdated: false,
    });
    expect(balanceFreshness('2026-03-08', today)).toMatchObject({ level: 'maybe', daysAgo: 2 });
  });

  it('3–4 дня — стареет, расчёты помечаются', () => {
    expect(balanceFreshness('2026-03-07', today)).toMatchObject({
      level: 'aging',
      daysAgo: 3,
      outdated: true,
    });
    expect(balanceFreshness('2026-03-06', today)).toMatchObject({ level: 'aging', daysAgo: 4 });
  });

  it('5 дней и больше — устарел', () => {
    expect(balanceFreshness('2026-03-05', today)).toMatchObject({
      level: 'stale',
      daysAgo: 5,
      outdated: true,
    });
    expect(balanceFreshness('2025-12-31', today)).toMatchObject({ level: 'stale', daysAgo: 69 });
  });

  it('через границу месяца и високосный февраль', () => {
    expect(balanceFreshness('2028-02-28', '2028-03-01')).toMatchObject({
      level: 'maybe',
      daysAgo: 2,
    });
    expect(balanceFreshness('2027-02-28', '2027-03-01')).toMatchObject({
      level: 'maybe',
      daysAgo: 1,
    });
  });

  it('без даты — ни разу не подтверждён и считается устаревшим', () => {
    expect(balanceFreshness(null, today)).toEqual({
      level: 'never',
      daysAgo: null,
      outdated: true,
    });
  });

  it('дата из будущего считается сегодняшней', () => {
    expect(balanceFreshness('2026-03-12', today)).toMatchObject({ level: 'fresh', daysAgo: 0 });
  });

  it('один устаревший остаток помечает весь набор', () => {
    expect(anyOutdated(['2026-03-10', '2026-03-09'], today)).toBe(false);
    expect(anyOutdated(['2026-03-10', '2026-03-07'], today)).toBe(true);
    expect(anyOutdated(['2026-03-10', null], today)).toBe(true);
    expect(anyOutdated([], today)).toBe(false);
  });
});

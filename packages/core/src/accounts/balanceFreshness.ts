import { daysBetween } from '../periods/payPeriod';

/*
 * Свежесть остатка счёта. Остаток вводится руками или приходит из выписки,
 * и чем он старше, тем меньше ему можно верить. Пороги — решение пользователя
 * (DECISIONS.md, 2026-12-19). Остаток подтверждается датой, поэтому «сутки»
 * считаются календарными днями: сегодня — свежий, со вчерашнего — уже «возможно».
 */

export type BalanceFreshnessLevel =
  /** Подтверждён сегодня. */
  | 'fresh'
  /** 1–2 дня: возможно, уже не актуален. */
  | 'maybe'
  /** 3–4 дня: стареет. */
  | 'aging'
  /** 5 дней и больше: устарел. */
  | 'stale'
  /** Остаток ни разу не подтверждали. */
  | 'never';

export const BALANCE_FRESHNESS_THRESHOLDS = {
  /** С этого числа дней остаток «возможно не актуален». */
  maybe: 1,
  /** С этого числа дней остаток «стареет». */
  aging: 3,
  /** С этого числа дней остаток «устарел». */
  stale: 5,
} as const;

export type BalanceFreshness = {
  level: BalanceFreshnessLevel;
  /** Сколько дней назад подтверждён остаток. null — ни разу. Дата из будущего считается сегодняшней. */
  daysAgo: number | null;
  /**
   * Расчёты по этому остатку надо помечать «по неактуальным данным»
   * (светофор, лимит, уведомления о нехватке). Включается, когда остаток стареет.
   */
  outdated: boolean;
};

export function balanceFreshness(balanceAsOf: string | null, today: string): BalanceFreshness {
  if (balanceAsOf === null) return { level: 'never', daysAgo: null, outdated: true };
  const daysAgo = Math.max(0, daysBetween(balanceAsOf, today));
  const level = levelFor(daysAgo);
  return { level, daysAgo, outdated: level === 'aging' || level === 'stale' };
}

function levelFor(daysAgo: number): BalanceFreshnessLevel {
  const t = BALANCE_FRESHNESS_THRESHOLDS;
  if (daysAgo >= t.stale) return 'stale';
  if (daysAgo >= t.aging) return 'aging';
  if (daysAgo >= t.maybe) return 'maybe';
  return 'fresh';
}

/** Хотя бы один остаток из набора устарел: весь расчёт идёт «по неактуальным данным». */
export function anyOutdated(balances: readonly (string | null)[], today: string): boolean {
  return balances.some((asOf) => balanceFreshness(asOf, today).outdated);
}

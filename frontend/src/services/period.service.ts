import { inclusiveDaysRemaining, payCycleOf, payPeriod, todayIso } from '@apartmoney/core';
import type { AppSettings, PayPeriod } from '@apartmoney/core';

export type PeriodSummary = {
  period: PayPeriod;
  /** Сколько дней, включая сегодня, должен покрывать остаток. */
  daysLeft: number;
};

/** Текущий период и дни до горизонта. Считает core, экран только показывает. */
export function periodSummary(settings: AppSettings | null, today = todayIso()): PeriodSummary {
  const period = payPeriod(today, payCycleOf(settings));
  return { period, daysLeft: inclusiveDaysRemaining(today, period.horizon) };
}

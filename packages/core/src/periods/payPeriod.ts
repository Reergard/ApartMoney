export class PeriodError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PeriodError';
  }
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type CivilDate = {
  year: number;
  month: number;
  day: number;
};

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseIsoDate(iso: string): CivilDate {
  const match = ISO_DATE.exec(iso);
  if (!match) throw new PeriodError(`Некорректная дата: ${iso}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) throw new PeriodError(`Некорректная дата: ${iso}`);
  const lastDay = daysInMonth(year, month);
  if (day < 1 || day > lastDay) throw new PeriodError(`Некорректная дата: ${iso}`);
  return { year, month, day };
}

export function formatIsoDate(date: CivilDate): string {
  const month = String(date.month).padStart(2, '0');
  const day = String(date.day).padStart(2, '0');
  return `${date.year}-${month}-${day}`;
}

export function addDays(iso: string, days: number): string {
  if (!Number.isSafeInteger(days)) throw new PeriodError('Сдвиг дней должен быть целым');
  const { year, month, day } = parseIsoDate(iso);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return formatIsoDate({
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  });
}

export function daysBetween(start: string, end: string): number {
  const from = parseIsoDate(start);
  const to = parseIsoDate(end);
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/** Сколько дней от сегодня до горизонта включительно. Если горизонт в прошлом — 0. */
export function inclusiveDaysRemaining(today: string, horizon: string): number {
  const span = daysBetween(today, horizon);
  return span < 0 ? 0 : span + 1;
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = index - nextYear * 12 + 1;
  return { year: nextYear, month: nextMonth };
}

function paydayOn(year: number, month: number, payday: number): string {
  const day = Math.min(payday, daysInMonth(year, month));
  return formatIsoDate({ year, month, day });
}

export type PayCycleConfig = {
  /** Число месяца, когда приходит зарплата. В коротком месяце сдвигается на последний день. */
  payday: number;
  /** Сколько дней после следующей зарплаты деньги ещё должны покрывать, если её задержат. */
  delayBufferDays: number;
};

export type PayPeriod = {
  /** Первый день цикла, включительно. */
  start: string;
  /** День следующей зарплаты или первое число следующего месяца. Не включается. */
  endExclusive: string;
  /** Последний день, до которого должен хватить остаток, включительно. */
  horizon: string;
  mode: 'paycycle' | 'calendar';
};

function assertConfig(config: PayCycleConfig): void {
  if (!Number.isSafeInteger(config.payday) || config.payday < 1 || config.payday > 31) {
    throw new PeriodError('День зарплаты должен быть от 1 до 31');
  }
  if (!Number.isSafeInteger(config.delayBufferDays) || config.delayBufferDays < 0) {
    throw new PeriodError('Запас на задержку зарплаты не может быть отрицательным');
  }
}

function calendarPeriod(today: string): PayPeriod {
  const { year, month } = parseIsoDate(today);
  const next = shiftMonth(year, month, 1);
  const start = formatIsoDate({ year, month, day: 1 });
  const endExclusive = formatIsoDate({ year: next.year, month: next.month, day: 1 });
  return {
    start,
    endExclusive,
    horizon: addDays(endExclusive, -1),
    mode: 'calendar',
  };
}

/**
 * Период «от зарплаты до зарплаты».
 * Если день зарплаты не задан, остаётся календарный месяц.
 */
export function payPeriod(today: string, config: PayCycleConfig | null): PayPeriod {
  parseIsoDate(today);
  if (config === null) return calendarPeriod(today);
  assertConfig(config);
  const { year, month } = parseIsoDate(today);
  const thisPayday = paydayOn(year, month, config.payday);
  const anchor = thisPayday <= today ? { year, month } : shiftMonth(year, month, -1);
  const start = paydayOn(anchor.year, anchor.month, config.payday);
  const next = shiftMonth(anchor.year, anchor.month, 1);
  const endExclusive = paydayOn(next.year, next.month, config.payday);
  return {
    start,
    endExclusive,
    horizon: addDays(endExclusive, config.delayBufferDays),
    mode: 'paycycle',
  };
}

/** Сегодняшняя календарная дата в локальной зоне устройства. В расчётах лучше передавать дату явно. */
export function todayIso(now = new Date()): string {
  return formatIsoDate({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

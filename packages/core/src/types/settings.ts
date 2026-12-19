import type { CurrencyCode } from '../money/money';
import type { PayCycleConfig } from '../periods/payPeriod';
import type { Id } from './account';

/**
 * Настройки, которые задаются при первом запуске. Одна запись на устройство.
 * `payday: null` — постоянной зарплаты нет (например, OSVČ), период считается по календарному месяцу.
 */
export type AppSettings = {
  baseCurrency: CurrencyCode;
  payday: number | null;
  /** Сколько дней после зарплаты деньги ещё должны покрывать, если её задержат. */
  delayBufferDays: number;
  /** Ожидаемая сумма зарплаты в минимальных единицах `baseCurrency`, если известна. */
  salaryMinor: number | null;
  /** Счёт, на который приходит зарплата. */
  salaryAccountId: Id | null;
  /** День, когда человек прошёл первый запуск (YYYY-MM-DD). null — ещё не прошёл. */
  onboardedOn: string | null;
};

/** Настройки цикла для `payPeriod`. Без дня зарплаты — календарный месяц. */
export function payCycleOf(settings: AppSettings | null): PayCycleConfig | null {
  if (settings === null || settings.payday === null) return null;
  return { payday: settings.payday, delayBufferDays: settings.delayBufferDays };
}

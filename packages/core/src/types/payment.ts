import type { CurrencyCode } from '../money/money';
import type { Id } from './account';

/** День недели по ISO: 1 понедельник … 7 воскресенье. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Recurrence =
  | { kind: 'weekly'; weekday: IsoWeekday }
  | { kind: 'monthly'; dayOfMonth: number }
  | { kind: 'quarterly'; dayOfMonth: number }
  | { kind: 'yearly'; month: number; dayOfMonth: number };

/**
 * Шаблон регулярного платежа. Привязан к счёту, не к абстрактному бюджету.
 * Сумма положительная: деньги уходят со счёта.
 */
export type RecurringPayment = {
  id: Id;
  accountId: Id;
  name: string;
  amountMinor: number;
  currency: CurrencyCode;
  recurrence: Recurrence;
  startsOn: string;
  endsOn: string | null;
  paused: boolean;
  note: string;
  matchHint: string;
};

/** 1 не отправлено, 2 отправлено и не прошло, 3 оплачено. Пропуск — отдельная отметка, не четвёртый видимый статус. */
export type PaymentInstanceStatus = 'unsent' | 'in_transit' | 'paid' | 'skipped';

export type PaymentInstance = {
  id: Id;
  templateId: Id;
  accountId: Id;
  /** Стабильный ключ периода, чтобы повторная генерация не плодила экземпляры. */
  periodKey: string;
  dueOn: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: PaymentInstanceStatus;
  matchedTransactionId: Id | null;
};

/** Скрытый статус: дата прошла, а платёж всё ещё «не отправлено». */
export function isOverdue(instance: PaymentInstance, today: string): boolean {
  return instance.status === 'unsent' && instance.dueOn < today;
}

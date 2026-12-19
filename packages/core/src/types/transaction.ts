import type { CurrencyCode } from '../money/money';
import type { Id } from './account';

export type TransactionStatus = 'pending' | 'posted';

export type TransactionSource = 'manual' | 'file' | 'screenshot' | 'receipt';

/**
 * Одна операция. Любой источник (файл, скриншот, ручной ввод) приводится к этому виду.
 * Сумма со знаком: приход больше нуля, расход меньше нуля.
 * Внутренний перевод — две такие операции с одним transferGroupId. Это не доход и не расход.
 */
export type Transaction = {
  id: Id;
  accountId: Id;
  amountMinor: number;
  currency: CurrencyCode;
  bookedOn: string;
  description: string;
  note: string;
  categoryId: Id | null;
  status: TransactionStatus;
  source: TransactionSource;
  externalId: string | null;
  transferGroupId: Id | null;
  projectId: Id | null;
  needsCategoryReview: boolean;
  /** Когда операцию внесли в приложение (ISO-момент). Ставит база. */
  createdAt: string;
};

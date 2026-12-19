import type { CurrencyCode } from '../money/money';

export type Id = string;

export type BankId = 'ceska_sporitelna' | 'raiffeisen' | 'other';

export type AccountKind = 'checking' | 'card' | 'savings' | 'cash' | 'investment' | 'loan';

/**
 * Счёт или карта — главная единица продукта.
 * Полный номер карты не хранится, только последние символы.
 */
export type Account = {
  id: Id;
  bankId: BankId;
  name: string;
  lastSymbols: string;
  currency: CurrencyCode;
  kind: AccountKind;
  /** Фактический остаток из банка или ручного ввода, в минимальных единицах. */
  balanceMinor: number;
  /** Дата, на которую подтверждён остаток (YYYY-MM-DD). null — остаток ни разу не подтверждали. */
  balanceAsOf: string | null;
  note: string;
  isBusiness: boolean;
  isShared: boolean;
  includeInNetWorth: boolean;
  archived: boolean;
};

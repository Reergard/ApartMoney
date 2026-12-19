import type { CurrencyCode } from '../money/money';

export type Id = string;

/**
 * Банки, которые приложение знает по имени и коду. GE Money Bank — теперь MONETA Money Bank,
 * розничные клиенты Citibank перешли в Raiffeisenbank, поэтому отдельно их нет.
 */
export type BankId =
  | 'ceska_sporitelna'
  | 'csob'
  | 'komercni'
  | 'raiffeisen'
  | 'moneta'
  | 'unicredit'
  | 'fio'
  | 'air'
  | 'mbank'
  | 'other';

export type AccountKind = 'checking' | 'card' | 'savings' | 'cash' | 'investment' | 'loan';

/**
 * Счёт или карта — главная единица продукта.
 * Полный номер карты не хранится, только последние 4 цифры. Номер счёта хранится целиком
 * (решение пользователя 2026-12-19): по нему импорт узнаёт счёт.
 */
export type Account = {
  id: Id;
  bankId: BankId;
  name: string;
  /** Последние 4 цифры: у карты вводятся, у счёта берутся из номера. */
  lastSymbols: string;
  /** Номер счёта «[префикс-]номер» без кода банка. '' у карт и наличных. */
  accountNumber: string;
  /** Код банка, 4 цифры. '' у карт и наличных. */
  bankCode: string;
  currency: CurrencyCode;
  kind: AccountKind;
  /** Фактический остаток из банка или ручного ввода, в минимальных единицах. */
  balanceMinor: number;
  /** Дата, на которую подтверждён остаток (YYYY-MM-DD). null — остаток ни разу не подтверждали. */
  balanceAsOf: string | null;
  /**
   * Когда остаток ввели (ISO-момент). Операции того же дня, внесённые позже, в остаток
   * из банка ещё не входят. null — остаток не вводили. Ставит база, не форма.
   */
  balanceSetAt: string | null;
  note: string;
  isBusiness: boolean;
  isShared: boolean;
  includeInNetWorth: boolean;
  archived: boolean;
};

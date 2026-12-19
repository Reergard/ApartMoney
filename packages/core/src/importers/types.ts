import type { CurrencyCode } from '../money/money';
import type { BankId } from '../types/account';

/*
 * Общий вид выписки после разбора. Любой формат (CSV, XLSX, XML, GPC, PDF)
 * приводится к нему, дальше — защита от дублей, экран проверки и запись.
 */

export type StatementFormat = 'csv' | 'xlsx' | 'camt' | 'gpc' | 'pdf';

export const STATEMENT_FORMAT_NAMES: Record<StatementFormat, string> = {
  csv: 'CSV',
  xlsx: 'Excel XLSX',
  camt: 'XML (camt.053)',
  gpc: 'GPC / ABO',
  pdf: 'PDF',
};

/** По чему узнать свой счёт в выписке. Любое поле может быть пустым. */
export type AccountHint = {
  /** Номер счёта `[префикс-]номер` без кода банка, без ведущих нулей. */
  accountNumber: string | null;
  bankCode: string | null;
  iban: string | null;
  /** Последние 4 цифры карты, если вся выписка по одной карте. */
  cardLast4: string | null;
};

export type ImportedRow = {
  /** Номер строки (или записи) в файле — чтобы человек нашёл её у себя. */
  line: number;
  bookedOn: string;
  /** Со знаком: приход больше нуля, расход меньше. */
  amountMinor: number;
  currency: CurrencyCode;
  /** Текст для списка: контрагент и сообщения через « · ». */
  description: string;
  counterparty: string;
  /** Id операции в банке. Главный ключ защиты от дублей. */
  externalId: string | null;
  /** Категория, которую дал банк (George «Kategorie»). Пока только для показа. */
  bankCategory: string | null;
  cardLast4: string | null;
  /** Почему строку стоит проверить глазами. Пусто — строка обычная. */
  doubts: string[];
};

export type SkippedRow = { line: number; reason: string };

export type StatementBalance = { amountMinor: number; currency: CurrencyCode; date: string };

export type ParsedStatement = {
  format: StatementFormat;
  bank: BankId | 'unknown';
  account: AccountHint;
  rows: ImportedRow[];
  /** Строки, которые не удалось прочитать (нет даты или суммы). */
  skipped: SkippedRow[];
  /** Конечный остаток по выписке, если банк его дал. */
  closingBalance: StatementBalance | null;
};

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

export function emptyHint(): AccountHint {
  return { accountNumber: null, bankCode: null, iban: null, cardLast4: null };
}

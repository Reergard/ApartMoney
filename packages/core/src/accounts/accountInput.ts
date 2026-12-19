import { MoneyError, parseMajorToMinor } from '../money/money';
import type { CurrencyCode } from '../money/money';
import { parseIsoDate, PeriodError } from '../periods/payPeriod';
import type { AccountKind, BankId } from '../types/account';
import { bankIdForCode, parseCzechAccountNumber, validateBankCode } from './czechAccount';

/*
 * Проверка того, что человек ввёл в форму счёта или остатка.
 * Экран хранит строки из полей как есть, а решает, что они значат, ядро.
 */

/** Последние 4 цифры карты: по ним карта узнаётся в выписке. Полный номер карты не храним. */
const LAST_DIGITS = /^\d{4}$/;

export const ACCOUNT_NAME_MAX = 60;

export type AccountInputErrors = Partial<
  Record<'name' | 'lastSymbols' | 'accountNumber' | 'bankCode' | 'balance', string>
>;

/** Что ввёл человек в форму счёта или карты (строки из полей). */
export type AccountInput = {
  name: string;
  kind: AccountKind;
  /** Карта: последние 4 цифры. */
  lastSymbols: string;
  /** Счёт: номер [префикс-]номер. */
  accountNumber: string;
  /** Счёт: код банка, 4 цифры. */
  bankCode: string;
};

/** Карта или счёт с номером. Наличные — ни то ни другое. */
export function isCardKind(kind: AccountKind): boolean {
  return kind === 'card';
}

export function hasAccountNumber(kind: AccountKind): boolean {
  return kind === 'checking' || kind === 'savings' || kind === 'loan' || kind === 'investment';
}

/**
 * Обязательные поля. Карта: название и последние 4 цифры.
 * Счёт: название, номер счёта и код банка. Наличные: только название.
 */
export function validateAccountInput(input: AccountInput): AccountInputErrors {
  const errors: AccountInputErrors = {};
  const name = input.name.trim();
  if (name === '') errors.name = 'Как называется счёт?';
  else if (name.length > ACCOUNT_NAME_MAX) errors.name = `Не длиннее ${ACCOUNT_NAME_MAX} символов`;

  if (isCardKind(input.kind)) {
    const digits = input.lastSymbols.trim();
    if (digits === '') errors.lastSymbols = 'Укажи последние 4 цифры карты';
    else if (!LAST_DIGITS.test(digits)) errors.lastSymbols = 'Ровно 4 цифры, полный номер не нужен';
  } else if (hasAccountNumber(input.kind)) {
    const number = parseCzechAccountNumber(input.accountNumber);
    if (!number.ok) errors.accountNumber = number.error;
    const codeError = validateBankCode(input.bankCode);
    if (codeError) errors.bankCode = codeError;
  }
  return errors;
}

export type NormalizedAccountFields = {
  bankId: BankId;
  lastSymbols: string;
  accountNumber: string;
  bankCode: string;
};

/**
 * Поля для записи после успешной проверки. У счёта банк определяется по коду,
 * последние 4 цифры берутся из номера. У карты номера и кода нет.
 */
export function normalizeAccountInput(
  input: AccountInput,
  cardBankId: BankId,
): NormalizedAccountFields {
  if (hasAccountNumber(input.kind)) {
    const number = parseCzechAccountNumber(input.accountNumber);
    if (!number.ok) throw new Error(number.error);
    const bankCode = input.bankCode.trim();
    return {
      bankId: bankIdForCode(bankCode),
      lastSymbols: number.lastDigits,
      accountNumber: number.normalized,
      bankCode,
    };
  }
  return {
    bankId: cardBankId,
    lastSymbols: isCardKind(input.kind) ? input.lastSymbols.trim() : '',
    accountNumber: '',
    bankCode: '',
  };
}

/** Обязательная сумма (остаток, зарплата): целые минимальные единицы или текст ошибки. */
export function parseRequiredAmount(
  raw: string,
  currency: CurrencyCode,
  options: { allowNegative: boolean; allowZero: boolean; emptyMessage: string },
): { ok: true; minor: number } | { ok: false; error: string } {
  if (raw.trim() === '') return { ok: false, error: options.emptyMessage };
  let minor: number;
  try {
    minor = parseMajorToMinor(raw, currency);
  } catch (error) {
    if (!(error instanceof MoneyError)) throw error;
    return { ok: false, error: 'Не похоже на сумму' };
  }
  if (minor < 0 && !options.allowNegative)
    return { ok: false, error: 'Сумма должна быть больше нуля' };
  if (minor === 0 && !options.allowZero)
    return { ok: false, error: 'Сумма должна быть больше нуля' };
  return { ok: true, minor };
}

export type BalanceInputResult =
  | { ok: true; balanceMinor: number; asOf: string }
  | { ok: false; errors: Partial<Record<'amount' | 'asOf', string>> };

/**
 * Ручной ввод остатка: сумма (может быть 0 или минус — овердрафт) и дата, на которую она верна.
 * Дата из будущего не принимается: остаток подтверждают по факту.
 */
export function parseBalanceInput(
  input: { amount: string; asOf: string },
  currency: CurrencyCode,
  today: string,
): BalanceInputResult {
  const errors: Partial<Record<'amount' | 'asOf', string>> = {};
  let balanceMinor = 0;
  const amount = parseRequiredAmount(input.amount, currency, {
    allowNegative: true,
    allowZero: true,
    emptyMessage: 'Сколько сейчас на счёте?',
  });
  if (amount.ok) balanceMinor = amount.minor;
  else errors.amount = amount.error;
  const asOf = input.asOf.trim();
  try {
    parseIsoDate(asOf);
    if (asOf > today) errors.asOf = 'Дата не может быть в будущем';
  } catch (error) {
    if (!(error instanceof PeriodError)) throw error;
    errors.asOf = 'Укажи дату';
  }
  if (errors.amount || errors.asOf) return { ok: false, errors };
  return { ok: true, balanceMinor, asOf };
}

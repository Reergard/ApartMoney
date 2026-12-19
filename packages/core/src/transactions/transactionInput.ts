import { parseIsoDate, PeriodError } from '../periods/payPeriod';
import type { CurrencyCode } from '../money/money';
import { parseRequiredAmount } from '../accounts/accountInput';
import type { Id } from '../types/account';

/*
 * Проверка ручного ввода операции. Экран хранит строки из полей, решает ядро.
 * Человек вводит сумму без знака, знак задаёт вид: расход — минус, доход — плюс.
 * Перевод — две операции (ноги) с одним transferGroupId.
 */

export type TransactionKind = 'expense' | 'income' | 'transfer';

export const TRANSACTION_DESCRIPTION_MAX = 120;
export const TRANSACTION_NOTE_MAX = 500;

/** Что ввёл человек (строки из полей). Валюта каждой ноги — валюта её счёта. */
export type TransactionInput = {
  kind: TransactionKind;
  accountId: Id | '';
  /** Перевод: счёт, куда пришли деньги. */
  toAccountId: Id | '';
  amount: string;
  /** Перевод между счетами в разных валютах: сколько пришло на второй счёт. */
  toAmount: string;
  bookedOn: string;
  description: string;
  categoryId: Id | '';
  note: string;
};

export type TransactionInputField =
  | 'accountId'
  | 'toAccountId'
  | 'amount'
  | 'toAmount'
  | 'bookedOn'
  | 'description'
  | 'categoryId'
  | 'note';

export type TransactionInputErrors = Partial<Record<TransactionInputField, string>>;

export type TransactionInputContext = {
  today: string;
  /** Валюта счёта по id. Если счёта нет — undefined. */
  currencyOf: (accountId: Id) => CurrencyCode | undefined;
};

/** Сумма к записи: расход со знаком минус, доход с плюсом. */
export function signedAmount(kind: 'expense' | 'income', minor: number): number {
  return kind === 'expense' ? -Math.abs(minor) : Math.abs(minor);
}

/** Нужна ли вторая сумма: перевод между счетами в разных валютах. */
export function needsToAmount(input: TransactionInput, ctx: TransactionInputContext): boolean {
  if (input.kind !== 'transfer' || !input.accountId || !input.toAccountId) return false;
  const from = ctx.currencyOf(input.accountId);
  const to = ctx.currencyOf(input.toAccountId);
  return from !== undefined && to !== undefined && from !== to;
}

/**
 * Обязательные поля: счёт, сумма больше нуля, дата не из будущего.
 * Расход и доход — ещё категория. Перевод — второй счёт, не тот же самый.
 */
export function validateTransactionInput(
  input: TransactionInput,
  ctx: TransactionInputContext,
): TransactionInputErrors {
  const errors: TransactionInputErrors = {};
  const fromCurrency = input.accountId ? ctx.currencyOf(input.accountId) : undefined;

  if (!input.accountId) {
    errors.accountId = input.kind === 'transfer' ? 'С какого счёта?' : 'Выбери счёт';
  } else if (fromCurrency === undefined) {
    errors.accountId = 'Счёт не найден';
  }

  const amount = parseRequiredAmount(input.amount, fromCurrency ?? 'CZK', {
    allowNegative: false,
    allowZero: false,
    emptyMessage: 'Укажи сумму',
  });
  if (!amount.ok) errors.amount = amount.error;

  const date = input.bookedOn.trim();
  try {
    parseIsoDate(date);
    if (date > ctx.today) errors.bookedOn = 'Дата не может быть в будущем';
  } catch (error) {
    if (!(error instanceof PeriodError)) throw error;
    errors.bookedOn = 'Укажи дату';
  }

  if (input.description.trim().length > TRANSACTION_DESCRIPTION_MAX) {
    errors.description = `Не длиннее ${TRANSACTION_DESCRIPTION_MAX} символов`;
  }
  if (input.note.trim().length > TRANSACTION_NOTE_MAX) {
    errors.note = `Не длиннее ${TRANSACTION_NOTE_MAX} символов`;
  }

  if (input.kind === 'transfer') {
    if (!input.toAccountId) errors.toAccountId = 'На какой счёт?';
    else if (ctx.currencyOf(input.toAccountId) === undefined) errors.toAccountId = 'Счёт не найден';
    else if (input.toAccountId === input.accountId) errors.toAccountId = 'Выбери другой счёт';
    if (needsToAmount(input, ctx)) {
      const to = parseRequiredAmount(input.toAmount, ctx.currencyOf(input.toAccountId) ?? 'CZK', {
        allowNegative: false,
        allowZero: false,
        emptyMessage: 'Сколько пришло на второй счёт?',
      });
      if (!to.ok) errors.toAmount = to.error;
    }
  } else if (!input.categoryId) {
    errors.categoryId = 'Выбери категорию';
  }
  return errors;
}

/** Одна нога операции, готовая к записи. */
export type TransactionLeg = {
  accountId: Id;
  amountMinor: number;
  currency: CurrencyCode;
};

export type NormalizedTransaction = {
  kind: TransactionKind;
  bookedOn: string;
  description: string;
  note: string;
  categoryId: Id | null;
  /** Расход или доход — одна нога. Перевод — две: [списание, зачисление]. */
  legs: TransactionLeg[];
};

export type TransactionInputResult =
  | { ok: true; value: NormalizedTransaction }
  | { ok: false; errors: TransactionInputErrors };

/** Проверяет и превращает ввод в ноги со знаком. */
export function parseTransactionInput(
  input: TransactionInput,
  ctx: TransactionInputContext,
): TransactionInputResult {
  const errors = validateTransactionInput(input, ctx);
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const fromCurrency = ctx.currencyOf(input.accountId) as CurrencyCode;
  const minor = mustParse(input.amount, fromCurrency);
  const base = {
    kind: input.kind,
    bookedOn: input.bookedOn.trim(),
    description: input.description.trim(),
    note: input.note.trim(),
  };

  if (input.kind !== 'transfer') {
    return {
      ok: true,
      value: {
        ...base,
        categoryId: input.categoryId || null,
        legs: [
          {
            accountId: input.accountId,
            amountMinor: signedAmount(input.kind, minor),
            currency: fromCurrency,
          },
        ],
      },
    };
  }

  const toCurrency = ctx.currencyOf(input.toAccountId) as CurrencyCode;
  const toMinor = toCurrency === fromCurrency ? minor : mustParse(input.toAmount, toCurrency);
  return {
    ok: true,
    value: {
      ...base,
      categoryId: null,
      legs: [
        { accountId: input.accountId, amountMinor: -minor, currency: fromCurrency },
        { accountId: input.toAccountId, amountMinor: toMinor, currency: toCurrency },
      ],
    },
  };
}

function mustParse(raw: string, currency: CurrencyCode): number {
  const parsed = parseRequiredAmount(raw, currency, {
    allowNegative: false,
    allowZero: false,
    emptyMessage: '',
  });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.minor;
}

import type { CurrencyCode } from '../money/money';
import type { Transaction } from '../types/transaction';
import type { Id } from '../types/account';

/*
 * Сколько пришло и сколько ушло. Внутренние переводы не считаются ни тем, ни другим.
 * Суммы в разных валютах переводятся в основную функцией convert (модуль currency).
 */

export type CashFlow = {
  currency: CurrencyCode;
  /** Пришло, больше или равно нулю. */
  incomeMinor: number;
  /** Ушло, больше или равно нулю (без знака). */
  expenseMinor: number;
  /** Сколько операций пропущено: для их валюты нет курса. */
  skipped: number;
};

export function cashFlow(
  transactions: readonly Transaction[],
  currency: CurrencyCode,
  convert: (amountMinor: number, from: CurrencyCode, on: string) => number | null,
): CashFlow {
  let incomeMinor = 0;
  let expenseMinor = 0;
  let skipped = 0;
  for (const t of transactions) {
    if (t.transferGroupId !== null) continue;
    const value =
      t.currency === currency ? t.amountMinor : convert(t.amountMinor, t.currency, t.bookedOn);
    if (value === null) {
      skipped += 1;
      continue;
    }
    if (value > 0) incomeMinor += value;
    else expenseMinor -= value;
  }
  return { currency, incomeMinor, expenseMinor, skipped };
}

/**
 * Остаток сейчас: подтверждённый остаток плюс операции счёта после него
 * (решение пользователя 2026-12-19). Подтверждённый остаток операции не меняют,
 * поэтому правка и удаление операции ничего не ломают.
 *
 * «После него»: дата операции позже даты остатка, или тот же день, но операцию внесли
 * в приложение позже, чем ввели остаток. Операции того же дня, внесённые раньше,
 * считаются уже учтёнными банком. Если остаток ни разу не вводили, прибавляются все операции.
 */
export function currentBalance(
  account: {
    id: Id;
    balanceMinor: number;
    balanceAsOf: string | null;
    balanceSetAt: string | null;
    currency: CurrencyCode;
  },
  transactions: readonly Transaction[],
): number {
  let balance = account.balanceMinor;
  for (const t of transactions) {
    if (t.accountId !== account.id || t.currency !== account.currency) continue;
    if (!countsAfterBalance(account, t)) continue;
    balance += t.amountMinor;
  }
  return balance;
}

function countsAfterBalance(
  account: { balanceAsOf: string | null; balanceSetAt: string | null },
  t: Transaction,
): boolean {
  if (account.balanceAsOf === null) return true;
  if (t.bookedOn > account.balanceAsOf) return true;
  if (t.bookedOn < account.balanceAsOf) return false;
  return account.balanceSetAt !== null && t.createdAt > account.balanceSetAt;
}

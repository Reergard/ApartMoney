import { describe, expect, it } from 'vitest';
import type { CurrencyCode } from '../money/money';
import { parseTransactionInput, validateTransactionInput } from './transactionInput';
import type { TransactionInput } from './transactionInput';

const currencies: Record<string, CurrencyCode> = { a: 'CZK', b: 'CZK', e: 'EUR' };
const ctx = { today: '2026-03-10', currencyOf: (id: string) => currencies[id] };

const base: TransactionInput = {
  kind: 'expense',
  accountId: 'a',
  toAccountId: '',
  amount: '250,50',
  toAmount: '',
  bookedOn: '2026-03-09',
  description: '  Магазин  ',
  categoryId: 'c1',
  note: '',
};

describe('validateTransactionInput', () => {
  it('пустая форма расхода: счёт, сумма, дата и категория обязательны', () => {
    const errors = validateTransactionInput(
      { ...base, accountId: '', amount: '', bookedOn: '', categoryId: '' },
      ctx,
    );
    expect(Object.keys(errors).sort()).toEqual(['accountId', 'amount', 'bookedOn', 'categoryId']);
  });

  it('ноль, минус и будущая дата не проходят', () => {
    expect(validateTransactionInput({ ...base, amount: '0' }, ctx).amount).toBeDefined();
    expect(validateTransactionInput({ ...base, amount: '-5' }, ctx).amount).toBeDefined();
    expect(validateTransactionInput({ ...base, bookedOn: '2026-03-11' }, ctx).bookedOn).toBe(
      'Дата не может быть в будущем',
    );
  });

  it('перевод: нужен второй счёт, не тот же самый, категория не нужна', () => {
    const transfer = { ...base, kind: 'transfer' as const, categoryId: '' };
    expect(validateTransactionInput(transfer, ctx).toAccountId).toBe('На какой счёт?');
    expect(validateTransactionInput({ ...transfer, toAccountId: 'a' }, ctx).toAccountId).toBe(
      'Выбери другой счёт',
    );
    expect(validateTransactionInput({ ...transfer, toAccountId: 'b' }, ctx)).toEqual({});
  });

  it('перевод в другую валюту требует вторую сумму', () => {
    const transfer = { ...base, kind: 'transfer' as const, toAccountId: 'e' };
    expect(validateTransactionInput(transfer, ctx).toAmount).toBeDefined();
    expect(validateTransactionInput({ ...transfer, toAmount: '10' }, ctx)).toEqual({});
  });
});

describe('parseTransactionInput', () => {
  it('расход записывается с минусом, доход с плюсом', () => {
    const expense = parseTransactionInput(base, ctx);
    expect(expense.ok && expense.value.legs).toEqual([
      { accountId: 'a', amountMinor: -25050, currency: 'CZK' },
    ]);
    expect(expense.ok && expense.value.description).toBe('Магазин');
    const income = parseTransactionInput({ ...base, kind: 'income' }, ctx);
    expect(income.ok && income.value.legs[0]?.amountMinor).toBe(25050);
  });

  it('перевод — две ноги без категории', () => {
    const result = parseTransactionInput(
      { ...base, kind: 'transfer', toAccountId: 'e', amount: '2500', toAmount: '100' },
      ctx,
    );
    expect(result.ok && result.value.categoryId).toBeNull();
    expect(result.ok && result.value.legs).toEqual([
      { accountId: 'a', amountMinor: -250000, currency: 'CZK' },
      { accountId: 'e', amountMinor: 10000, currency: 'EUR' },
    ]);
  });
});

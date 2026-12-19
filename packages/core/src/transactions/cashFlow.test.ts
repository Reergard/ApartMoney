import { describe, expect, it } from 'vitest';
import type { Transaction } from '../types/transaction';
import { cashFlow, currentBalance } from './cashFlow';

function tx(
  id: string,
  accountId: string,
  amountMinor: number,
  bookedOn: string,
  extra: Partial<Transaction> = {},
): Transaction {
  return {
    id,
    accountId,
    amountMinor,
    currency: 'CZK',
    bookedOn,
    description: '',
    note: '',
    categoryId: null,
    status: 'posted',
    source: 'manual',
    externalId: null,
    transferGroupId: null,
    projectId: null,
    needsCategoryReview: false,
    createdAt: '2026-03-01T10:00:00.000Z',
    ...extra,
  };
}

describe('currentBalance', () => {
  const account = {
    id: 'a',
    balanceMinor: 1_000_000,
    balanceAsOf: '2026-03-02',
    balanceSetAt: '2026-03-02T12:00:00.000Z',
    currency: 'CZK' as const,
  };

  it('прибавляет только операции этого счёта после даты остатка', () => {
    const list = [
      tx('1', 'a', -30_000, '2026-03-03'),
      // Тот же день: внесена до ввода остатка — уже в нём, после — считается.
      tx('2', 'a', -99_999, '2026-03-02', { createdAt: '2026-03-02T09:00:00.000Z' }),
      tx('5', 'a', -1_000, '2026-03-02', { createdAt: '2026-03-02T13:00:00.000Z' }),
      tx('3', 'b', -50_000, '2026-03-04'),
      tx('4', 'a', 20_000, '2026-03-05'),
    ];
    expect(currentBalance(account, list)).toBe(989_000);
  });

  it('без подтверждённого остатка считает все операции', () => {
    expect(
      currentBalance({ ...account, balanceMinor: 0, balanceAsOf: null, balanceSetAt: null }, [
        tx('1', 'a', -100, '2026-01-01'),
      ]),
    ).toBe(-100);
  });
});

describe('cashFlow', () => {
  it('переводы не доход и не расход, чужая валюта пересчитывается', () => {
    const list = [
      tx('1', 'a', 500_000, '2026-03-01'),
      tx('2', 'a', -120_000, '2026-03-02'),
      tx('3', 'a', -300_000, '2026-03-03', { transferGroupId: 'g' }),
      tx('4', 'b', 300_000, '2026-03-03', { transferGroupId: 'g' }),
      tx('5', 'e', -1_000, '2026-03-04', { currency: 'EUR' }),
      tx('6', 'u', -1_000, '2026-03-04', { currency: 'UAH' }),
    ];
    const flow = cashFlow(list, 'CZK', (minor, from) => (from === 'EUR' ? minor * 25 : null));
    expect(flow).toEqual({
      currency: 'CZK',
      incomeMinor: 500_000,
      expenseMinor: 145_000,
      skipped: 1,
    });
  });
});

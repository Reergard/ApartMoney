import { describe, expect, it } from 'vitest';
import type { Transaction } from '../types/transaction';
import { findTransferCandidates, transferPairKey } from './transfers';

let n = 0;
function tx(
  accountId: string,
  amountMinor: number,
  bookedOn: string,
  extra: Partial<Transaction> = {},
): Transaction {
  n += 1;
  return {
    id: `t${n}`,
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

describe('findTransferCandidates', () => {
  it('находит минус и такой же плюс на другом счёте в пределах 3 дней', () => {
    const out = tx('a', -100000, '2026-03-01');
    const inc = tx('b', 100000, '2026-03-04');
    const found = findTransferCandidates([out, inc]);
    expect(found).toHaveLength(1);
    expect(found[0]?.outgoing.id).toBe(out.id);
    expect(found[0]?.incoming.id).toBe(inc.id);
    expect(found[0]?.daysApart).toBe(3);
  });

  it('не предлагает: 4 дня, тот же счёт, другая сумма, другая валюта, уже перевод', () => {
    const out = tx('a', -100000, '2026-03-01');
    expect(findTransferCandidates([out, tx('b', 100000, '2026-03-05')])).toEqual([]);
    expect(findTransferCandidates([out, tx('a', 100000, '2026-03-01')])).toEqual([]);
    expect(findTransferCandidates([out, tx('b', 100001, '2026-03-01')])).toEqual([]);
    expect(
      findTransferCandidates([out, tx('b', 100000, '2026-03-01', { currency: 'EUR' })]),
    ).toEqual([]);
    expect(
      findTransferCandidates([out, tx('b', 100000, '2026-03-01', { transferGroupId: 'g' })]),
    ).toEqual([]);
  });

  it('пропускает отклонённые пары', () => {
    const out = tx('a', -5000, '2026-03-01');
    const inc = tx('b', 5000, '2026-03-01');
    const dismissed = new Set([transferPairKey(out.id, inc.id)]);
    expect(findTransferCandidates([out, inc], { dismissed })).toEqual([]);
  });

  it('каждая операция в одной паре, ближайшая по дате выигрывает', () => {
    const out = tx('a', -5000, '2026-03-05');
    const far = tx('b', 5000, '2026-03-02');
    const near = tx('c', 5000, '2026-03-05');
    const found = findTransferCandidates([out, far, near]);
    expect(found).toHaveLength(1);
    expect(found[0]?.incoming.id).toBe(near.id);
  });
});

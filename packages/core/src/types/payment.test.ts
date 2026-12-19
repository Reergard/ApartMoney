import { describe, expect, it } from 'vitest';
import type { PaymentInstance } from './payment';
import { isOverdue } from './payment';

function instance(status: PaymentInstance['status'], dueOn: string): PaymentInstance {
  return {
    id: 'i1',
    templateId: 't1',
    accountId: 'a1',
    periodKey: '2026-12',
    dueOn,
    amountMinor: 140_000,
    currency: 'CZK',
    status,
    matchedTransactionId: null,
  };
}

describe('isOverdue', () => {
  it('показывает просрочку только если дата прошла и платёж не отправлен', () => {
    expect(isOverdue(instance('unsent', '2026-12-14'), '2026-12-15')).toBe(true);
    expect(isOverdue(instance('unsent', '2026-12-15'), '2026-12-15')).toBe(false);
    expect(isOverdue(instance('in_transit', '2026-12-01'), '2026-12-15')).toBe(false);
    expect(isOverdue(instance('paid', '2026-12-01'), '2026-12-15')).toBe(false);
    expect(isOverdue(instance('skipped', '2026-12-01'), '2026-12-15')).toBe(false);
  });
});

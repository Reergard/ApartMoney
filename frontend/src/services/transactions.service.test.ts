import { describe, expect, it } from 'vitest';
import { memoryDatabase } from '../db/testing';
import { createAccount, emptyAccountDraft } from './accounts.service';
import {
  buildItems,
  currentBalances,
  draftFromLegs,
  emptyTransactionDraft,
  groupByDay,
  linkTransfer,
  removeTransaction,
  saveTransaction,
  transferSuggestions,
  unlinkTransfer,
} from './transactions.service';
import type { TransactionDraft } from './transactions.service';

// Только вымышленные данные.
const TODAY = '2026-03-10';

async function setup() {
  const { db } = await memoryDatabase();
  const base = { ...emptyAccountDraft('CZK'), bankCode: '5500', balance: '1000' };
  const a = await createAccount(
    db,
    { ...base, name: 'Účet A', accountNumber: '1234567813' },
    '2026-03-01',
  );
  const b = await createAccount(
    db,
    { ...base, name: 'Účet B', accountNumber: '19-2000145399' },
    '2026-03-01',
  );
  return { db, a, b };
}

function expense(accountId: string, patch: Partial<TransactionDraft> = {}): TransactionDraft {
  return {
    ...emptyTransactionDraft(accountId, '2026-03-05'),
    amount: '120,50',
    categoryId: 'sys-groceries',
    description: 'Obchod',
    ...patch,
  };
}

describe('операции', () => {
  it('расход пишется с минусом, остаток сейчас уменьшается, подтверждённый — нет', async () => {
    const { db, a } = await setup();
    await saveTransaction(db, expense(a.id), null, TODAY);
    const [t] = await db.transactions.list();
    expect(t).toMatchObject({
      amountMinor: -12_050,
      categoryId: 'sys-groceries',
      source: 'manual',
    });
    const accounts = await db.accounts.list();
    expect(currentBalances(accounts, await db.transactions.list()).get(a.id)).toBe(
      100_000 - 12_050,
    );
    expect((await db.accounts.get(a.id))?.balanceMinor).toBe(100_000);
  });

  it('без категории или с будущей датой не сохраняется', async () => {
    const { db, a } = await setup();
    await expect(
      saveTransaction(db, expense(a.id, { categoryId: '' }), null, TODAY),
    ).rejects.toThrow(/категорию/);
    await expect(
      saveTransaction(db, expense(a.id, { bookedOn: '2026-03-11' }), null, TODAY),
    ).rejects.toThrow(/будущем/);
    expect(await db.transactions.list()).toHaveLength(0);
  });

  it('перевод — две ноги, одна строка в списке, правка и удаление вместе', async () => {
    const { db, a, b } = await setup();
    await saveTransaction(
      db,
      expense(a.id, { kind: 'transfer', toAccountId: b.id, amount: '300', categoryId: '' }),
      null,
      TODAY,
    );
    let legs = await db.transactions.list();
    expect(legs.map((t) => t.amountMinor).sort()).toEqual([-30_000, 30_000]);
    expect(legs[0]?.transferGroupId).toBe(legs[1]?.transferGroupId);
    const items = buildItems(legs, await db.accounts.list(), await db.categories.list());
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe('transfer');

    const draft = draftFromLegs(legs);
    expect(draft).toMatchObject({
      kind: 'transfer',
      accountId: a.id,
      toAccountId: b.id,
      amount: '300',
    });
    await saveTransaction(db, { ...draft, amount: '350' }, legs, TODAY);
    legs = await db.transactions.list();
    expect(legs.map((t) => t.amountMinor).sort()).toEqual([-35_000, 35_000]);

    await removeTransaction(db, legs);
    expect(await db.transactions.list()).toEqual([]);
  });

  it('расход, ставший переводом, заменяется двумя ногами', async () => {
    const { db, a, b } = await setup();
    await saveTransaction(db, expense(a.id), null, TODAY);
    const old = await db.transactions.list();
    await saveTransaction(
      db,
      { ...draftFromLegs(old), kind: 'transfer', toAccountId: b.id, categoryId: '' },
      old,
      TODAY,
    );
    const legs = await db.transactions.list();
    expect(legs).toHaveLength(2);
    expect(legs.every((t) => t.categoryId === null && t.transferGroupId !== null)).toBe(true);
  });

  it('пара «похоже на перевод»: да — связывается, «это не перевод» — больше не предлагается', async () => {
    const { db, a, b } = await setup();
    await saveTransaction(
      db,
      expense(a.id, { amount: '500', bookedOn: '2026-03-02' }),
      null,
      TODAY,
    );
    await saveTransaction(
      db,
      expense(b.id, {
        kind: 'income',
        amount: '500',
        bookedOn: '2026-03-04',
        categoryId: 'sys-other-income',
      }),
      null,
      TODAY,
    );
    let all = await db.transactions.list();
    const [pair] = transferSuggestions(all, []);
    expect(pair).toBeDefined();
    if (!pair) return;
    await linkTransfer(db, pair);
    all = await db.transactions.list();
    expect(transferSuggestions(all, [])).toEqual([]);
    expect(all.every((t) => t.categoryId === null)).toBe(true);

    await unlinkTransfer(db, all);
    all = await db.transactions.list();
    expect(all.every((t) => t.transferGroupId === null)).toBe(true);
    expect(transferSuggestions(all, await db.transferDismissals.list())).toEqual([]);
  });

  it('группы по дням от новых к старым', async () => {
    const { db, a } = await setup();
    await saveTransaction(db, expense(a.id, { bookedOn: '2026-03-09' }), null, TODAY);
    await saveTransaction(db, expense(a.id, { bookedOn: '2026-03-10' }), null, TODAY);
    await saveTransaction(db, expense(a.id, { bookedOn: '2026-03-01' }), null, TODAY);
    const items = buildItems(await db.transactions.list(), await db.accounts.list(), []);
    expect(groupByDay(items, TODAY).map((g) => g.label)).toEqual(['Сегодня', 'Вчера', '1 марта']);
  });
});

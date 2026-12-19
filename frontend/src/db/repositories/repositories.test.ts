import type { Account, RecurringPayment } from '@apartmoney/core';
import { describe, expect, it } from 'vitest';
import { DbError } from '../driver';
import { memoryDatabase } from '../testing';
import type { Database, NewAccount, NewTransaction } from './index';

const spořitelna: NewAccount = {
  bankId: 'ceska_sporitelna',
  name: 'Běžný účet',
  lastSymbols: '7805',
  accountNumber: '19-1234567805',
  bankCode: '0800',
  currency: 'CZK',
  kind: 'checking',
  balanceMinor: 2_500_000,
  balanceAsOf: '2026-12-18',
  note: '',
  isBusiness: false,
  isShared: false,
  includeInNetWorth: true,
  archived: false,
};

function spending(accountId: string, overrides: Partial<NewTransaction> = {}): NewTransaction {
  return {
    accountId,
    amountMinor: -45_990,
    currency: 'CZK',
    bookedOn: '2026-12-10',
    description: 'Albert',
    note: '',
    categoryId: null,
    status: 'posted',
    source: 'manual',
    externalId: null,
    transferGroupId: null,
    projectId: null,
    needsCategoryReview: false,
    ...overrides,
  };
}

async function withAccount(): Promise<{
  db: Database;
  account: Account;
  driver: Awaited<ReturnType<typeof memoryDatabase>>['driver'];
}> {
  const { db, driver } = await memoryDatabase();
  const account = await db.accounts.create(spořitelna);
  return { db, account, driver };
}

describe('accounts', () => {
  it('создаёт, читает и правит счёт без потерь', async () => {
    const { db, account } = await withAccount();
    expect(await db.accounts.get(account.id)).toEqual(account);
    await db.accounts.update({ ...account, name: 'Hlavní', isBusiness: true });
    expect((await db.accounts.get(account.id))?.name).toBe('Hlavní');
    expect((await db.accounts.get(account.id))?.isBusiness).toBe(true);
  });

  it('обновляет остаток вместе с датой подтверждения', async () => {
    const { db, account } = await withAccount();
    await db.accounts.setBalance(account.id, 1_000_050, '2026-12-19');
    const stored = await db.accounts.get(account.id);
    expect(stored?.balanceMinor).toBe(1_000_050);
    expect(stored?.balanceAsOf).toBe('2026-12-19');
  });

  it('архив прячет счёт из обычного списка', async () => {
    const { db, account } = await withAccount();
    await db.accounts.setArchived(account.id, true);
    expect(await db.accounts.list()).toEqual([]);
    expect((await db.accounts.list({ includeArchived: true })).map((a) => a.id)).toEqual([
      account.id,
    ]);
  });

  it('не пускает дробные деньги и плохие даты', async () => {
    const { db } = await memoryDatabase();
    await expect(db.accounts.create({ ...spořitelna, balanceMinor: 10.5 })).rejects.toThrow(
      DbError,
    );
    await expect(db.accounts.create({ ...spořitelna, balanceAsOf: '18.12.2026' })).rejects.toThrow(
      /CHECK/,
    );
  });

  it('код банка — только 4 цифры или пусто (у карты)', async () => {
    const { db } = await memoryDatabase();
    await expect(db.accounts.create({ ...spořitelna, bankCode: '08' })).rejects.toThrow(/CHECK/);
    const card = await db.accounts.create({
      ...spořitelna,
      kind: 'card',
      lastSymbols: '0042',
      accountNumber: '',
      bankCode: '',
    });
    expect(await db.accounts.get(card.id)).toEqual(card);
  });

  it('правка несуществующего счёта — ошибка', async () => {
    const { db, account } = await withAccount();
    await expect(db.accounts.update({ ...account, id: 'нет' })).rejects.toThrow(/не найден/);
  });

  it('счёт с операциями удалить нельзя', async () => {
    const { db, account, driver } = await withAccount();
    await db.transactions.create(spending(account.id));
    await expect(driver.run('DELETE FROM accounts WHERE id = ?', [account.id])).rejects.toThrow(
      /FOREIGN KEY/,
    );
  });

  it('пустой счёт удаляется, счёт зарплаты очищает настройку', async () => {
    const { db, account } = await withAccount();
    await db.settings.save({
      baseCurrency: 'CZK',
      payday: 10,
      delayBufferDays: 0,
      salaryMinor: null,
      salaryAccountId: account.id,
      onboardedOn: '2026-12-01',
    });
    expect(await db.accounts.usage(account.id)).toEqual({
      transactions: 0,
      recurringPayments: 0,
      paymentInstances: 0,
    });
    await db.accounts.remove(account.id);
    expect(await db.accounts.get(account.id)).toBeNull();
    expect((await db.settings.get())?.salaryAccountId).toBeNull();
    await expect(db.accounts.remove(account.id)).rejects.toThrow(/не найден/);
  });

  it('usage считает привязанные операции, а remove их не трогает', async () => {
    const { db, account } = await withAccount();
    await db.transactions.create(spending(account.id));
    await db.transactions.create(spending(account.id, { amountMinor: -100 }));
    expect((await db.accounts.usage(account.id)).transactions).toBe(2);
    await expect(db.accounts.remove(account.id)).rejects.toThrow(/FOREIGN KEY/);
    expect(await db.accounts.get(account.id)).not.toBeNull();
  });

  it('падает на строке с неизвестным банком, а не отдаёт мусор', async () => {
    const { db, account, driver } = await withAccount();
    await driver.run("UPDATE accounts SET bank_id = 'kb' WHERE id = ?", [account.id]);
    await expect(db.accounts.get(account.id)).rejects.toThrow(/bank_id/);
  });
});

describe('transactions', () => {
  it('фильтрует по счёту и датам включительно', async () => {
    const { db, account } = await withAccount();
    const other = await db.accounts.create({
      ...spořitelna,
      bankId: 'raiffeisen',
      name: 'Raiffeisen',
    });
    await db.transactions.create(spending(account.id, { bookedOn: '2026-12-01' }));
    const mid = await db.transactions.create(spending(account.id, { bookedOn: '2026-12-10' }));
    await db.transactions.create(spending(account.id, { bookedOn: '2026-12-20' }));
    await db.transactions.create(spending(other.id, { bookedOn: '2026-12-10' }));

    const found = await db.transactions.list({
      accountId: account.id,
      from: '2026-12-05',
      to: '2026-12-10',
    });
    expect(found).toEqual([mid]);
    expect(await db.transactions.list({ from: '2026-12-10', to: '2026-12-10' })).toHaveLength(2);
  });

  it('внутренний перевод пишется двумя ногами одним целым', async () => {
    const { db, account } = await withAccount();
    const other = await db.accounts.create({
      ...spořitelna,
      bankId: 'raiffeisen',
      name: 'Raiffeisen',
    });
    await db.inTransaction(async (repos) => {
      await repos.transactions.create(
        spending(account.id, { amountMinor: -320_000, transferGroupId: 'g1' }),
      );
      await repos.transactions.create(
        spending(other.id, { amountMinor: 320_000, transferGroupId: 'g1' }),
      );
    });
    const legs = await db.transactions.listTransferGroup('g1');
    expect(legs.map((t) => t.amountMinor)).toEqual([-320_000, 320_000]);
  });

  it('пачка откатывается целиком, если одна запись плохая', async () => {
    const { db, account } = await withAccount();
    await expect(
      db.inTransaction(async (repos) => {
        await repos.transactions.create(spending(account.id));
        await repos.transactions.create(spending('нет-такого-счёта'));
      }),
    ).rejects.toThrow(/FOREIGN KEY/);
    expect(await db.transactions.list()).toEqual([]);
  });

  it('удаление категории оставляет операцию без категории и с флагом как был', async () => {
    const { db, account } = await withAccount();
    const food = await db.categories.create({
      name: 'Еда',
      kind: 'expense',
      parentId: null,
      isSystem: false,
    });
    const t = await db.transactions.create(spending(account.id, { categoryId: food.id }));
    await db.categories.remove(food.id);
    expect((await db.transactions.get(t.id))?.categoryId).toBeNull();
  });

  it('находит операцию по id из выписки', async () => {
    const { db, account } = await withAccount();
    const t = await db.transactions.create(
      spending(account.id, { externalId: 'CS-77', source: 'file' }),
    );
    expect(await db.transactions.findByExternalId(account.id, 'CS-77')).toEqual([t]);
  });

  it('правка и удаление', async () => {
    const { db, account } = await withAccount();
    const t = await db.transactions.create(spending(account.id, { status: 'pending' }));
    await db.transactions.update({ ...t, status: 'posted', note: 'проверено' });
    expect(await db.transactions.get(t.id)).toEqual({ ...t, status: 'posted', note: 'проверено' });
    await db.transactions.remove(t.id);
    expect(await db.transactions.get(t.id)).toBeNull();
  });
});

describe('categories', () => {
  it('вложенная категория поднимается наверх, когда родителя удалили', async () => {
    const { db } = await memoryDatabase();
    const food = await db.categories.create({
      name: 'Еда',
      kind: 'expense',
      parentId: null,
      isSystem: false,
    });
    const groceries = await db.categories.create({
      name: 'Продукты',
      kind: 'expense',
      parentId: food.id,
      isSystem: false,
    });
    await db.categories.create({
      name: 'Зарплата',
      kind: 'income',
      parentId: null,
      isSystem: true,
    });
    const own = (await db.categories.list({ kind: 'expense' })).filter((c) => !c.isSystem);
    expect(own.map((c) => c.name)).toEqual(['Еда', 'Продукты']);
    await db.categories.remove(food.id);
    expect((await db.categories.get(groceries.id))?.parentId).toBeNull();
  });
});

describe('этап 5: переводы, отклонённые пары, курсы', () => {
  it('связывает две операции в перевод и развязывает обратно', async () => {
    const { db, account } = await withAccount();
    const other = await db.accounts.create({ ...spořitelna, name: 'Spořicí', lastSymbols: '0000' });
    const out = await db.transactions.create(spending(account.id, { amountMinor: -10_000 }));
    const inc = await db.transactions.create(spending(other.id, { amountMinor: 10_000 }));
    await db.transactions.setTransferGroup([out.id, inc.id], 'g1');
    expect((await db.transactions.listTransferGroup('g1')).map((t) => t.id)).toEqual([
      out.id,
      inc.id,
    ]);
    await db.transactions.setTransferGroup([out.id, inc.id], null);
    expect(await db.transactions.listTransferGroup('g1')).toEqual([]);
  });

  it('отклонённая пара хранится, пока живы обе операции', async () => {
    const { db, account } = await withAccount();
    const a = await db.transactions.create(spending(account.id));
    const b = await db.transactions.create(spending(account.id, { amountMinor: 45_990 }));
    await db.transferDismissals.add(a.id, b.id);
    await db.transferDismissals.add(a.id, b.id);
    expect(await db.transferDismissals.list()).toEqual([{ outgoingId: a.id, incomingId: b.id }]);
    await db.transactions.remove(b.id);
    expect(await db.transferDismissals.list()).toEqual([]);
  });

  it('курсы: запись таблицы, ручной курс, последняя дата', async () => {
    const { db } = await memoryDatabase();
    await db.exchangeRates.saveTable(
      { date: '2026-03-05', rates: [{ currency: 'EUR', amount: 1, rateMilli: 25_000 }] },
      'cnb',
    );
    await db.exchangeRates.saveTable(
      { date: '2026-03-06', rates: [{ currency: 'EUR', amount: 1, rateMilli: 25_100 }] },
      'manual',
    );
    await db.exchangeRates.saveTable(
      { date: '2026-03-06', rates: [{ currency: 'EUR', amount: 1, rateMilli: 25_200 }] },
      'cnb',
    );
    const tables = await db.exchangeRates.listTables();
    expect(tables).toEqual([
      { date: '2026-03-05', rates: [{ currency: 'EUR', amount: 1, rateMilli: 25_000 }] },
      { date: '2026-03-06', rates: [{ currency: 'EUR', amount: 1, rateMilli: 25_200 }] },
    ]);
    expect(await db.exchangeRates.latest()).toEqual({ date: '2026-03-06', source: 'cnb' });
  });

  it('категория знает, сколько у неё операций', async () => {
    const { db, account } = await withAccount();
    await db.transactions.create(spending(account.id, { categoryId: 'sys-groceries' }));
    expect(await db.categories.usage('sys-groceries')).toBe(1);
    expect(await db.categories.usage('sys-cafe')).toBe(0);
  });
});

describe('projects', () => {
  it('хранит цель или её отсутствие', async () => {
    const { db } = await memoryDatabase();
    const repair = await db.projects.create({
      name: 'Ремонт',
      note: '',
      targetMinor: 15_000_000,
      currency: 'CZK',
      archived: false,
    });
    const trip = await db.projects.create({
      name: 'Отпуск',
      note: '',
      targetMinor: null,
      currency: 'EUR',
      archived: false,
    });
    expect(await db.projects.get(repair.id)).toEqual(repair);
    expect(await db.projects.get(trip.id)).toEqual(trip);
    await db.projects.update({ ...trip, archived: true });
    expect((await db.projects.list()).map((p) => p.name)).toEqual(['Ремонт']);
  });
});

describe('recurring payments и экземпляры', () => {
  const rent = (accountId: string): Omit<RecurringPayment, 'id'> => ({
    accountId,
    name: 'Нájem',
    amountMinor: 1_850_000,
    currency: 'CZK',
    recurrence: { kind: 'monthly', dayOfMonth: 15 },
    startsOn: '2026-01-01',
    endsOn: null,
    paused: false,
    note: '',
    matchHint: 'NAJEM',
  });

  it('сохраняет каждый вид повтора без потерь', async () => {
    const { db, account } = await withAccount();
    const recurrences: RecurringPayment['recurrence'][] = [
      { kind: 'weekly', weekday: 5 },
      { kind: 'monthly', dayOfMonth: 31 },
      { kind: 'quarterly', dayOfMonth: 1 },
      { kind: 'yearly', month: 3, dayOfMonth: 31 },
    ];
    for (const recurrence of recurrences) {
      const created = await db.recurringPayments.create({ ...rent(account.id), recurrence });
      expect(await db.recurringPayments.get(created.id)).toEqual(created);
    }
  });

  it('пауза прячет шаблон из обычного списка', async () => {
    const { db, account } = await withAccount();
    const p = await db.recurringPayments.create(rent(account.id));
    await db.recurringPayments.update({ ...p, paused: true });
    expect(await db.recurringPayments.list()).toEqual([]);
    expect(
      await db.recurringPayments.list({ accountId: account.id, includePaused: true }),
    ).toHaveLength(1);
  });

  it('не принимает нулевую сумму и конец раньше начала', async () => {
    const { db, account } = await withAccount();
    await expect(
      db.recurringPayments.create({ ...rent(account.id), amountMinor: 0 }),
    ).rejects.toThrow(/CHECK/);
    await expect(
      db.recurringPayments.create({ ...rent(account.id), endsOn: '2025-12-31' }),
    ).rejects.toThrow(/CHECK/);
  });

  it('повторная генерация не создаёт дубль и не сбрасывает статус', async () => {
    const { db, account } = await withAccount();
    const p = await db.recurringPayments.create(rent(account.id));
    const draft = {
      templateId: p.id,
      accountId: account.id,
      periodKey: '2026-12',
      dueOn: '2026-12-15',
      amountMinor: p.amountMinor,
      currency: p.currency,
      status: 'unsent' as const,
      matchedTransactionId: null,
    };
    const first = await db.paymentInstances.ensure(draft);
    expect(first.created).toBe(true);
    await db.paymentInstances.setStatus(first.instance.id, 'in_transit');

    const second = await db.paymentInstances.ensure(draft);
    expect(second.created).toBe(false);
    expect(second.instance.id).toBe(first.instance.id);
    expect(second.instance.status).toBe('in_transit');
    expect(await db.paymentInstances.list({ templateId: p.id })).toHaveLength(1);
  });

  it('оплата связывается с операцией, а удаление операции снимает ссылку', async () => {
    const { db, account } = await withAccount();
    const p = await db.recurringPayments.create(rent(account.id));
    const { instance } = await db.paymentInstances.ensure({
      templateId: p.id,
      accountId: account.id,
      periodKey: '2026-12',
      dueOn: '2026-12-15',
      amountMinor: p.amountMinor,
      currency: 'CZK',
      status: 'unsent',
      matchedTransactionId: null,
    });
    const t = await db.transactions.create(spending(account.id, { amountMinor: -1_850_000 }));
    await db.paymentInstances.setStatus(instance.id, 'paid', t.id);
    expect((await db.paymentInstances.get(instance.id))?.matchedTransactionId).toBe(t.id);

    await db.transactions.remove(t.id);
    const after = await db.paymentInstances.get(instance.id);
    expect(after?.matchedTransactionId).toBeNull();
    expect(after?.status).toBe('paid');
  });

  it('список по сроку и счёту, удаление шаблона уносит его экземпляры', async () => {
    const { db, account } = await withAccount();
    const p = await db.recurringPayments.create(rent(account.id));
    for (const [periodKey, dueOn] of [
      ['2026-12', '2026-12-15'],
      ['2027-01', '2027-01-15'],
    ] as const) {
      await db.paymentInstances.ensure({
        templateId: p.id,
        accountId: account.id,
        periodKey,
        dueOn,
        amountMinor: p.amountMinor,
        currency: 'CZK',
        status: 'unsent',
        matchedTransactionId: null,
      });
    }
    const december = await db.paymentInstances.list({
      accountId: account.id,
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(december.map((i) => i.periodKey)).toEqual(['2026-12']);

    await db.recurringPayments.remove(p.id);
    expect(await db.paymentInstances.list()).toEqual([]);
  });
});

describe('settings', () => {
  const settings = {
    baseCurrency: 'CZK',
    payday: 10,
    delayBufferDays: 0,
    salaryMinor: 4_500_000,
    salaryAccountId: null,
    onboardedOn: '2026-12-19',
  } as const;

  it('до первого запуска настроек нет', async () => {
    const { db } = await memoryDatabase();
    expect(await db.settings.get()).toBeNull();
  });

  it('сохраняет и перезаписывает одну строку', async () => {
    const { db, driver } = await memoryDatabase();
    const account = await db.accounts.create(spořitelna);
    await db.settings.save({ ...settings, salaryAccountId: account.id });
    await db.settings.save({
      ...settings,
      salaryAccountId: account.id,
      payday: null,
      salaryMinor: null,
    });
    expect(await db.settings.get()).toEqual({
      ...settings,
      salaryAccountId: account.id,
      payday: null,
      salaryMinor: null,
    });
    expect(await driver.all('SELECT id FROM settings')).toEqual([{ id: 1 }]);
  });

  it('база не принимает день зарплаты вне 1–31 и ссылку на чужой счёт', async () => {
    const { db } = await memoryDatabase();
    await expect(db.settings.save({ ...settings, payday: 32 })).rejects.toThrow();
    await expect(
      db.settings.save({ ...settings, salaryAccountId: 'нет-такого' }),
    ).rejects.toThrow();
  });
});

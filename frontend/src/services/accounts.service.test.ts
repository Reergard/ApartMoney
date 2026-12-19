import { describe, expect, it } from 'vitest';
import { memoryDatabase } from '../db/testing';
import {
  createAccount,
  emptyAccountDraft,
  freshnessView,
  removeAccount,
  saveBalance,
  updateAccount,
} from './accounts.service';
import type { AccountDraft } from './accounts.service';

// Только вымышленные данные.
const draft: AccountDraft = {
  ...emptyAccountDraft('CZK'),
  name: ' Testovací účet ',
  accountNumber: '1234567813',
  bankCode: '5500',
  balance: '500',
};

describe('счета', () => {
  it('новый счёт: имя без пробелов по краям, остаток подтверждён сегодня', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(db, draft, '2026-01-05');
    expect(account).toMatchObject({
      name: 'Testovací účet',
      balanceMinor: 50_000,
      balanceAsOf: '2026-01-05',
    });
  });

  it('новый счёт не создаётся без названия, 4 цифр и остатка', async () => {
    const { db } = await memoryDatabase();
    await expect(createAccount(db, { ...draft, name: ' ' })).rejects.toThrow(/называется/);
    await expect(createAccount(db, { ...draft, accountNumber: '' })).rejects.toThrow(/номер/);
    await expect(createAccount(db, { ...draft, bankCode: '' })).rejects.toThrow(/код банка/);
    await expect(createAccount(db, { ...draft, kind: 'card' })).rejects.toThrow(/4 цифры/);
    await expect(createAccount(db, { ...draft, balance: '' })).rejects.toThrow(/на счёте/);
    expect(await db.accounts.list()).toHaveLength(0);
  });

  it('счёт: банк по коду и последние цифры из номера; карта: 4 цифры, без номера', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(db, draft);
    expect(account).toMatchObject({
      bankId: 'raiffeisen',
      lastSymbols: '7813',
      accountNumber: '1234567813',
      bankCode: '5500',
    });
    const card = await createAccount(db, {
      ...draft,
      kind: 'card',
      bankId: 'ceska_sporitelna',
      lastSymbols: '0042',
    });
    expect(card).toMatchObject({
      bankId: 'ceska_sporitelna',
      lastSymbols: '0042',
      accountNumber: '',
      bankCode: '',
    });
  });

  it('правка меняет поля, валюту — только у пустого счёта', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(db, draft);
    await updateAccount(db, account.id, {
      ...draft,
      name: 'Spoření',
      kind: 'savings',
      currency: 'EUR',
    });
    expect(await db.accounts.get(account.id)).toMatchObject({
      name: 'Spoření',
      kind: 'savings',
      currency: 'EUR',
    });

    await db.transactions.create({
      accountId: account.id,
      amountMinor: -100,
      currency: 'EUR',
      bookedOn: '2026-01-05',
      description: 'Test',
      note: '',
      categoryId: null,
      status: 'posted',
      source: 'manual',
      externalId: null,
      transferGroupId: null,
      projectId: null,
      needsCategoryReview: false,
    });
    await expect(updateAccount(db, account.id, { ...draft, currency: 'CZK' })).rejects.toThrow(
      /валюту/,
    );
    await updateAccount(db, account.id, { ...draft, name: 'Ještě jinak', currency: 'EUR' });
    expect((await db.accounts.get(account.id))?.name).toBe('Ještě jinak');
  });

  it('ручной остаток пишется в минимальных единицах с датой', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(db, draft);
    await saveBalance(db, account, { amount: '-12,30', asOf: '2026-01-04' }, '2026-01-05');
    expect(await db.accounts.get(account.id)).toMatchObject({
      balanceMinor: -1230,
      balanceAsOf: '2026-01-04',
    });
    await expect(
      saveBalance(db, account, { amount: '10', asOf: '2026-01-06' }, '2026-01-05'),
    ).rejects.toThrow(/будущем/);
  });

  it('удаляет только пустой счёт', async () => {
    const { db } = await memoryDatabase();
    const empty = await createAccount(db, draft);
    await removeAccount(db, empty.id);
    expect(await db.accounts.get(empty.id)).toBeNull();

    const used = await createAccount(db, draft);
    await db.recurringPayments.create({
      accountId: used.id,
      name: 'Test',
      amountMinor: 1000,
      currency: 'CZK',
      recurrence: { kind: 'monthly', dayOfMonth: 5 },
      startsOn: '2026-01-01',
      endsOn: null,
      paused: false,
      note: '',
      matchHint: '',
    });
    await expect(removeAccount(db, used.id)).rejects.toThrow(/архив/);
  });

  it('слова для свежести остатка', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(db, draft);
    const at = (asOf: string | null) =>
      freshnessView({ ...account, balanceAsOf: asOf }, '2026-01-10');
    expect(at(null)).toMatchObject({ level: 'never', text: 'Баланс не вводили', label: null });
    expect(at('2026-01-10')).toMatchObject({ text: 'Обновлён сегодня', label: null });
    expect(at('2026-01-09')).toMatchObject({
      text: 'Обновлён вчера',
      label: 'Возможно не актуален',
    });
    expect(at('2026-01-07')).toMatchObject({ text: 'Обновлён 3 дня назад', label: 'Стареет' });
    expect(at('2026-01-05')).toMatchObject({ text: 'Обновлён 5 дней назад', label: 'Устарел' });
    expect(at('2025-12-20')).toMatchObject({ text: 'Обновлён 21 день назад' });
  });
});

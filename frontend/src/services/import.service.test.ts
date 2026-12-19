import { describe, expect, it } from 'vitest';
import { currentBalance } from '@apartmoney/core';
import type { ParsedStatement } from '@apartmoney/core';
import { memoryDatabase } from '../db/testing';
import { createAccount, emptyAccountDraft } from './accounts.service';
import {
  balanceUpdateFor,
  draftFromStatement,
  guessAccount,
  readStatement,
  reviewForAccount,
  saveImport,
} from './import.service';

// Выдуманная выписка в формате CSV.
const csv = [
  'Datum zaúčtování;Číslo účtu vlastníka;Částka;Měna;Název protiúčtu;ID transakce',
  '05.03.2026;1234567813/5500;-150,00;CZK;Test Obchod;X1',
  '06.03.2026;1234567813/5500;2 000,00;CZK;Test Firma;X2',
].join('\n');

describe('импорт выписки', () => {
  it('узнаёт счёт, сохраняет строки, повторный импорт даёт только дубли', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(
      db,
      {
        ...emptyAccountDraft('CZK'),
        name: 'Účet',
        accountNumber: '1234567813',
        bankCode: '5500',
        balance: '0',
      },
      '2026-03-01',
    );
    const parsed = await readStatement(
      { name: 'v.csv', bytes: new TextEncoder().encode(csv) },
      'CZK',
    );
    expect(guessAccount(parsed, await db.accounts.list())).toBe(account.id);

    const first = reviewForAccount(parsed, account, await db.transactions.list());
    expect(first.selected.size).toBe(2);
    const count = await saveImport(db, {
      accountId: account.id,
      rows: first.rows.filter((_, i) => first.selected.has(i)),
      updateBalance: null,
    });
    expect(count).toBe(2);
    const saved = await db.transactions.list();
    expect(
      saved.map((t) => [t.amountMinor, t.source, t.externalId, t.needsCategoryReview]),
    ).toEqual([
      [-15_000, 'file', 'X1', true],
      [200_000, 'file', 'X2', true],
    ]);

    const again = reviewForAccount(parsed, account, saved);
    expect(again.selected.size).toBe(0);
    expect(again.rows.every((r) => r.verdict === 'duplicate')).toBe(true);
  });

  it('баланс из выписки: только та же валюта и не старее подтверждённого', async () => {
    const { db } = await memoryDatabase();
    const account = await createAccount(
      db,
      {
        ...emptyAccountDraft('CZK'),
        name: 'Účet',
        accountNumber: '1234567813',
        bankCode: '5500',
        balance: '0',
      },
      '2026-03-05',
    );
    const parsed = await readStatement(
      { name: 'v.csv', bytes: new TextEncoder().encode(csv) },
      'CZK',
    );
    const withBalance = {
      ...parsed,
      closingBalance: { amountMinor: 50_000, currency: 'CZK' as const, date: '2026-03-06' },
    };
    expect(balanceUpdateFor(withBalance, account, '2026-03-10')).toEqual(
      withBalance.closingBalance,
    );
    expect(
      balanceUpdateFor(
        { ...withBalance, closingBalance: { ...withBalance.closingBalance, date: '2026-03-04' } },
        account,
        '2026-03-10',
      ),
    ).toBeNull();
    expect(
      balanceUpdateFor(
        { ...withBalance, closingBalance: { ...withBalance.closingBalance, currency: 'EUR' } },
        account,
        '2026-03-10',
      ),
    ).toBeNull();
    await saveImport(db, {
      accountId: account.id,
      rows: [],
      updateBalance: withBalance.closingBalance,
    });
    expect(await db.accounts.get(account.id)).toMatchObject({
      balanceMinor: 50_000,
      balanceAsOf: '2026-03-06',
    });
  });
});

describe('новый счёт из выписки', () => {
  const parsed: ParsedStatement = {
    format: 'pdf',
    bank: 'raiffeisen',
    account: { accountNumber: '1234567813', bankCode: '5500', iban: null, cardLast4: null },
    rows: [
      {
        line: 1,
        bookedOn: '2026-03-31',
        amountMinor: -10_000,
        currency: 'CZK',
        description: 'Test',
        counterparty: '',
        externalId: null,
        bankCategory: null,
        cardLast4: null,
        doubts: [],
      },
    ],
    skipped: [],
    closingBalance: { amountMinor: 123_450, currency: 'CZK', date: '2026-03-31' },
  };

  it('подставляет банк, номер и конечный остаток с его датой', () => {
    const draft = draftFromStatement(parsed, 'raiffeisen', 'CZK');
    expect(draft).toMatchObject({
      bankId: 'raiffeisen',
      accountNumber: '1234567813',
      bankCode: '5500',
      balance: '1234,50',
      balanceAsOf: '2026-03-31',
    });
  });

  it('операции в день остатка не считаются дважды', async () => {
    const { db } = await memoryDatabase();
    const draft = { ...draftFromStatement(parsed, 'raiffeisen', 'CZK'), name: 'RB' };
    const account = await createAccount(db, draft, '2026-04-02');
    expect(account.balanceAsOf).toBe('2026-03-31');
    const review = reviewForAccount(parsed, account, []);
    await saveImport(db, {
      accountId: account.id,
      rows: review.rows,
      sameAsManual: [],
      updateBalance: balanceUpdateFor(parsed, account, '2026-04-02'),
    });
    const saved = (await db.accounts.get(account.id))!;
    expect(currentBalance(saved, await db.transactions.list())).toBe(123_450);
  });
});

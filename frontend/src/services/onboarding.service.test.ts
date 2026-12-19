import { describe, expect, it } from 'vitest';
import { memoryDatabase } from '../db/testing';
import type { OnboardingDraft } from './onboarding.service';
import {
  emptyDraft,
  finishOnboarding,
  parseSalary,
  syncAccountsWithBanks,
  validateAccounts,
  validateSalary,
} from './onboarding.service';

const draft: OnboardingDraft = {
  ...emptyDraft,
  banks: ['ceska_sporitelna', 'raiffeisen'],
  accounts: [
    {
      key: 'k1',
      bankId: 'ceska_sporitelna',
      name: 'Běžný účet',
      kind: 'checking',
      lastSymbols: '',
      accountNumber: '19-1234567805',
      bankCode: '0800',
      balance: '12 000,50',
    },
    {
      key: 'k2',
      bankId: 'raiffeisen',
      name: 'Karta',
      kind: 'card',
      lastSymbols: '9876',
      accountNumber: '',
      bankCode: '',
      balance: '-300',
    },
  ],
  payday: '10',
  salary: '45 000',
  salaryAccountKey: 'k1',
};

describe('онбординг', () => {
  it('добавляет счёт новому банку и убирает счета снятого', () => {
    const accounts = syncAccountsWithBanks({ ...draft, banks: ['raiffeisen', 'other'] });
    expect(accounts.map((a) => a.bankId)).toEqual(['raiffeisen', 'other']);
  });

  it('проверяет счета и зарплату', () => {
    expect(validateAccounts(draft)).toEqual({});
    expect(
      validateAccounts({
        ...draft,
        accounts: [{ ...draft.accounts[0], name: ' ', accountNumber: '', balance: '' }],
      }),
    ).toEqual({
      'k1.name': expect.any(String),
      'k1.accountNumber': 'Укажи номер счёта',
      'k1.balance': expect.any(String),
    });
    expect(
      validateAccounts({ ...draft, accounts: [{ ...draft.accounts[1], lastSymbols: '' }] }),
    ).toEqual({ 'k2.lastSymbols': 'Укажи последние 4 цифры карты' });
    expect(
      validateAccounts({ ...draft, accounts: [{ ...draft.accounts[0], bankCode: '5500' }] }),
    ).toEqual({ 'k1.bankCode': 'Код 5500 — это Raiffeisenbank' });
    expect(
      validateSalary({ ...draft, payday: '32', salary: 'abc', salaryAccountKey: null }),
    ).toEqual({
      payday: expect.any(String),
      salary: expect.any(String),
      salaryAccountKey: expect.any(String),
    });
    expect(validateSalary({ ...draft, salary: '' })).toEqual({ salary: 'Сколько приходит?' });
    expect(validateSalary({ ...draft, hasSalary: false, payday: '', salary: '' })).toEqual({});
  });

  it('сумма зарплаты разбирается в целые единицы и обязательна', () => {
    expect(parseSalary('45 000,50', 'CZK')).toEqual({ ok: true, minor: 4_500_050 });
    expect(parseSalary('', 'CZK')).toMatchObject({ ok: false });
    expect(parseSalary('-5', 'CZK')).toMatchObject({ ok: false });
  });

  it('записывает счета и настройки', async () => {
    const { db } = await memoryDatabase();
    const settings = await finishOnboarding(db, draft, '2026-12-19');
    const accounts = await db.accounts.list();
    expect(
      accounts.map((a) => [
        a.bankId,
        a.kind,
        a.lastSymbols,
        a.accountNumber,
        a.bankCode,
        a.balanceMinor,
        a.balanceAsOf,
      ]),
    ).toEqual([
      ['ceska_sporitelna', 'checking', '7805', '19-1234567805', '0800', 1_200_050, '2026-12-19'],
      ['raiffeisen', 'card', '9876', '', '', -30_000, '2026-12-19'],
    ]);
    expect(settings).toEqual({
      baseCurrency: 'CZK',
      payday: 10,
      delayBufferDays: 0,
      salaryMinor: 4_500_000,
      salaryAccountId: accounts[0].id,
      onboardedOn: '2026-12-19',
    });
    expect(await db.settings.get()).toEqual(settings);
  });

  it('без зарплаты день и счёт не сохраняются', async () => {
    const { db } = await memoryDatabase();
    const settings = await finishOnboarding(db, { ...draft, hasSalary: false }, '2026-12-19');
    expect(settings).toMatchObject({ payday: null, salaryMinor: null, salaryAccountId: null });
  });
});

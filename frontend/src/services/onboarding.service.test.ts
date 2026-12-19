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
      lastSymbols: '1234',
      kind: 'checking',
    },
    { key: 'k2', bankId: 'raiffeisen', name: 'Karta', lastSymbols: '9876', kind: 'card' },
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
        accounts: [{ ...draft.accounts[0], name: ' ', lastSymbols: '1234 5678 9012' }],
      }),
    ).toEqual({ 'k1.name': expect.any(String), 'k1.lastSymbols': expect.any(String) });
    expect(
      validateSalary({ ...draft, payday: '32', salary: 'abc', salaryAccountKey: null }),
    ).toEqual({
      payday: expect.any(String),
      salary: expect.any(String),
      salaryAccountKey: expect.any(String),
    });
    expect(validateSalary({ ...draft, hasSalary: false, payday: '' })).toEqual({});
  });

  it('сумма зарплаты разбирается в целые единицы, пустая — не ошибка', () => {
    expect(parseSalary('45 000,50', 'CZK')).toBe(4_500_050);
    expect(parseSalary('', 'CZK')).toBeNull();
    expect(parseSalary('-5', 'CZK')).toBe('invalid');
  });

  it('записывает счета и настройки', async () => {
    const { db } = await memoryDatabase();
    const settings = await finishOnboarding(db, draft, '2026-12-19');
    const accounts = await db.accounts.list();
    expect(accounts.map((a) => [a.bankId, a.lastSymbols, a.currency])).toEqual([
      ['ceska_sporitelna', '1234', 'CZK'],
      ['raiffeisen', '9876', 'CZK'],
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

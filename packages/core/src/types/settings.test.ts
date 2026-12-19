import { describe, expect, it } from 'vitest';
import type { AppSettings } from './settings';
import { payCycleOf } from './settings';

const base: AppSettings = {
  baseCurrency: 'CZK',
  payday: 10,
  delayBufferDays: 2,
  salaryMinor: 4_500_000,
  salaryAccountId: 'a1',
  onboardedOn: '2026-12-19',
};

describe('payCycleOf', () => {
  it('берёт день зарплаты и запас из настроек', () => {
    expect(payCycleOf(base)).toEqual({ payday: 10, delayBufferDays: 2 });
  });

  it('без зарплаты или без настроек возвращает null — календарный месяц', () => {
    expect(payCycleOf({ ...base, payday: null })).toBeNull();
    expect(payCycleOf(null)).toBeNull();
  });
});

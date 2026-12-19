import { describe, expect, it } from 'vitest';
import {
  normalizeAccountInput,
  parseBalanceInput,
  parseRequiredAmount,
  validateAccountInput,
} from './accountInput';

const blank = { name: '', lastSymbols: '', accountNumber: '', bankCode: '' };

describe('validateAccountInput', () => {
  it('карта: название и последние 4 цифры', () => {
    expect(
      validateAccountInput({ ...blank, kind: 'card', name: 'Karta', lastSymbols: '0042' }),
    ).toEqual({});
    expect(validateAccountInput({ ...blank, kind: 'card' })).toEqual({
      name: expect.any(String),
      lastSymbols: 'Укажи последние 4 цифры карты',
    });
    for (const bad of ['123', '12345', '12a4']) {
      expect(
        validateAccountInput({ ...blank, kind: 'card', name: 'Karta', lastSymbols: bad }),
      ).toHaveProperty('lastSymbols');
    }
  });

  it('счёт: название, номер и код банка, цифры карты не нужны', () => {
    const account = { ...blank, kind: 'checking' as const, name: 'Účet' };
    expect(
      validateAccountInput({ ...account, accountNumber: '19-1234567805', bankCode: '0800' }),
    ).toEqual({});
    expect(validateAccountInput(account)).toEqual({
      accountNumber: 'Укажи номер счёта',
      bankCode: 'Укажи код банка',
    });
    expect(
      validateAccountInput({ ...account, accountNumber: '1234567800', bankCode: '08' }),
    ).toEqual({ accountNumber: expect.any(String), bankCode: expect.any(String) });
  });

  it('наличным нужно только название', () => {
    expect(validateAccountInput({ ...blank, kind: 'cash', name: 'Hotovost' })).toEqual({});
    expect(validateAccountInput({ ...blank, kind: 'cash', name: 'x'.repeat(61) })).toHaveProperty(
      'name',
    );
  });
});

describe('normalizeAccountInput', () => {
  it('счёт: банк по коду, последние цифры из номера', () => {
    expect(
      normalizeAccountInput(
        {
          ...blank,
          kind: 'savings',
          name: 'Spoření',
          accountNumber: '0019-1234567805',
          bankCode: '5500',
        },
        'ceska_sporitelna',
      ),
    ).toEqual({
      bankId: 'raiffeisen',
      lastSymbols: '7805',
      accountNumber: '19-1234567805',
      bankCode: '5500',
    });
  });

  it('карта: банк из выбора, номера и кода нет', () => {
    expect(
      normalizeAccountInput(
        {
          ...blank,
          kind: 'card',
          name: 'Karta',
          lastSymbols: ' 0042 ',
          accountNumber: '123',
          bankCode: '0800',
        },
        'raiffeisen',
      ),
    ).toEqual({ bankId: 'raiffeisen', lastSymbols: '0042', accountNumber: '', bankCode: '' });
  });
});

describe('parseRequiredAmount', () => {
  const salary = { allowNegative: false, allowZero: false, emptyMessage: 'Укажи сумму' };
  it('пустая, ноль, минус и мусор — ошибки', () => {
    expect(parseRequiredAmount('', 'CZK', salary)).toEqual({ ok: false, error: 'Укажи сумму' });
    expect(parseRequiredAmount('0', 'CZK', salary)).toMatchObject({ ok: false });
    expect(parseRequiredAmount('-5', 'CZK', salary)).toMatchObject({ ok: false });
    expect(parseRequiredAmount('пять', 'CZK', salary)).toMatchObject({ ok: false });
    expect(parseRequiredAmount('30 000', 'CZK', salary)).toEqual({ ok: true, minor: 3_000_000 });
  });
});

describe('parseBalanceInput', () => {
  const today = '2026-03-10';

  it('читает сумму в минимальных единицах без float', () => {
    expect(parseBalanceInput({ amount: '1 234,56', asOf: today }, 'CZK', today)).toEqual({
      ok: true,
      balanceMinor: 123_456,
      asOf: today,
    });
  });

  it('ноль и минус (овердрафт) допустимы', () => {
    expect(parseBalanceInput({ amount: '0', asOf: today }, 'CZK', today)).toMatchObject({
      balanceMinor: 0,
    });
    expect(parseBalanceInput({ amount: '-150,5', asOf: '2026-03-01' }, 'CZK', today)).toMatchObject(
      {
        balanceMinor: -15_050,
      },
    );
  });

  it('пустая сумма, мусор и будущая дата — ошибки по полям', () => {
    expect(parseBalanceInput({ amount: '', asOf: today }, 'CZK', today)).toEqual({
      ok: false,
      errors: { amount: expect.any(String) },
    });
    expect(parseBalanceInput({ amount: 'abc', asOf: '2026-03-11' }, 'CZK', today)).toEqual({
      ok: false,
      errors: { amount: expect.any(String), asOf: expect.any(String) },
    });
    expect(parseBalanceInput({ amount: '10', asOf: '31.12.2026' }, 'CZK', today)).toEqual({
      ok: false,
      errors: { asOf: expect.any(String) },
    });
  });
});

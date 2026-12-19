import { describe, expect, it } from 'vitest';
import {
  bankCodeFor,
  bankIdForCode,
  formatAccountNumber,
  parseCzechAccountNumber,
  validateBankCode,
} from './czechAccount';

// Номера вымышленные, но с верной контрольной суммой.
describe('parseCzechAccountNumber', () => {
  it('принимает номер с префиксом и без, убирает пробелы и ведущие нули', () => {
    expect(parseCzechAccountNumber('1234567805')).toEqual({
      ok: true,
      normalized: '1234567805',
      lastDigits: '7805',
    });
    expect(parseCzechAccountNumber(' 000019-1234 567 805 ')).toMatchObject({
      normalized: '19-1234567805',
    });
    expect(parseCzechAccountNumber('100001')).toMatchObject({ ok: true, lastDigits: '0001' });
    expect(parseCzechAccountNumber('19-1234567805/0800')).toMatchObject({
      normalized: '19-1234567805',
    });
  });

  it('ловит опечатки по модулю 11 и неверный формат', () => {
    expect(parseCzechAccountNumber('')).toEqual({ ok: false, error: 'Укажи номер счёта' });
    expect(parseCzechAccountNumber('1234567800')).toMatchObject({ ok: false });
    expect(parseCzechAccountNumber('18-1234567805')).toMatchObject({ ok: false });
    expect(parseCzechAccountNumber('12345678901')).toMatchObject({ ok: false });
    expect(parseCzechAccountNumber('CZ65 0800')).toMatchObject({ ok: false });
  });
});

describe('код банка', () => {
  it('4 цифры обязательны', () => {
    expect(validateBankCode('0800')).toBeNull();
    expect(validateBankCode('')).not.toBeNull();
    expect(validateBankCode('800')).not.toBeNull();
  });

  it('известные банки узнаются по коду и обратно', () => {
    expect(bankIdForCode('0800')).toBe('ceska_sporitelna');
    expect(bankIdForCode('5500')).toBe('raiffeisen');
    expect(bankIdForCode('0100')).toBe('komercni');
    expect(bankIdForCode('0600')).toBe('moneta');
    expect(bankIdForCode('2010')).toBe('fio');
    expect(bankIdForCode('9999')).toBe('other');
    expect(bankCodeFor('raiffeisen')).toBe('5500');
    expect(bankCodeFor('air')).toBe('3030');
    expect(bankCodeFor('other')).toBe('');
    expect(formatAccountNumber('19-1234567805', '0800')).toBe('19-1234567805/0800');
  });
});

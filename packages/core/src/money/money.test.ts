import { describe, expect, it } from 'vitest';
import {
  abs,
  add,
  allocate,
  compare,
  CURRENCY_CODES,
  currencySymbol,
  divide,
  formatMajorInput,
  formatMoney,
  isCurrencyCode,
  money,
  MoneyError,
  multiply,
  negate,
  parseMajor,
  parseMajorToMinor,
  subtract,
  sum,
  zero,
} from './money';

const czk = (amountMinor: number) => money(amountMinor, 'CZK');

describe('money', () => {
  it('отказывается от дробных и небезопасных чисел', () => {
    expect(() => money(10.5, 'CZK')).toThrow(MoneyError);
    expect(() => money(Number.MAX_SAFE_INTEGER + 2, 'CZK')).toThrow(MoneyError);
  });

  it('складывает и вычитает только одну валюту', () => {
    expect(add(czk(1050), czk(50))).toEqual(czk(1100));
    expect(subtract(czk(1050), czk(50))).toEqual(czk(1000));
    expect(negate(czk(1050))).toEqual(czk(-1050));
    expect(() => add(czk(1), money(1, 'EUR'))).toThrow(MoneyError);
  });

  it('умножает на целое и суммирует список', () => {
    expect(multiply(czk(100), 12)).toEqual(czk(1200));
    expect(sum([czk(10), czk(-3), czk(2)], 'CZK')).toEqual(czk(9));
    expect(sum([], 'EUR')).toEqual(zero('EUR'));
  });

  it('сравнивает и определяет знак', () => {
    expect(compare(czk(1), czk(2))).toBe(-1);
    expect(compare(czk(2), czk(2))).toBe(0);
    expect(abs(czk(-4))).toEqual(czk(4));
  });

  it('делит с явным округлением', () => {
    expect(divide(czk(5), 2, 'floor')).toEqual(czk(2));
    expect(divide(czk(5), 2, 'halfAwayFromZero')).toEqual(czk(3));
    expect(divide(czk(-5), 2, 'floor')).toEqual(czk(-3));
    expect(divide(czk(-5), 2, 'halfAwayFromZero')).toEqual(czk(-3));
    expect(divide(czk(100), 3)).toEqual(czk(33));
    expect(() => divide(czk(1), 0)).toThrow(MoneyError);
  });

  it('делит сумму без потери минимальной единицы', () => {
    const parts = allocate(czk(1000), 3);
    expect(parts).toEqual([czk(334), czk(333), czk(333)]);
    expect(parts.reduce((total, part) => add(total, part), zero('CZK'))).toEqual(czk(1000));
    expect(allocate(czk(-1000), 3)).toEqual([czk(-334), czk(-333), czk(-333)]);
  });

  it('разбирает чешские и американские суммы без float', () => {
    expect(parseMajor('10 000', 'CZK').amountMinor).toBe(1_000_000);
    expect(parseMajor('1 234,56', 'CZK').amountMinor).toBe(123_456);
    expect(parseMajor('1.234,56', 'CZK').amountMinor).toBe(123_456);
    expect(parseMajor('10,50', 'CZK').amountMinor).toBe(1050);
    expect(parseMajor('10.50', 'CZK').amountMinor).toBe(1050);
    expect(parseMajor('1.234', 'CZK').amountMinor).toBe(123_400);
    expect(parseMajor('−20,5', 'CZK').amountMinor).toBe(-2050);
    expect(parseMajor('10,995', 'CZK').amountMinor).toBe(1100);
    expect(parseMajor('1,234.56', 'USD').amountMinor).toBe(123_456);
    expect(parseMajor('100.5', 'JPY').amountMinor).toBe(101);
    expect(parseMajor('1,234', 'JPY').amountMinor).toBe(1234);
  });

  it('форматирует из целых единиц', () => {
    expect(formatMoney(czk(123_456))).toBe('1\u00a0234,56\u00a0Kč');
    expect(formatMoney(czk(-50))).toBe('−0,50\u00a0Kč');
    expect(formatMoney(money(100, 'JPY'))).toBe('100\u00a0¥');
    expect(formatMoney(money(123_456, 'USD'))).toBe('1\u00a0234.56\u00a0$');
  });

  it('знает список валют и их знаки', () => {
    expect(CURRENCY_CODES[0]).toBe('CZK');
    expect(CURRENCY_CODES.every(isCurrencyCode)).toBe(true);
    expect(currencySymbol('CZK')).toBe('Kč');
    expect(currencySymbol('EUR')).toBe('€');
  });
});

describe('formatMajorInput', () => {
  it('даёт строку для поля, которая читается обратно', () => {
    expect(formatMajorInput(money(123_456, 'CZK'))).toBe('1234,56');
    expect(formatMajorInput(money(-15_050, 'CZK'))).toBe('-150,50');
    expect(formatMajorInput(money(500_000, 'CZK'))).toBe('5000');
    expect(formatMajorInput(money(-1_999, 'USD'))).toBe('-19.99');
    expect(formatMajorInput(money(1200, 'JPY'))).toBe('1200');
    for (const minor of [0, 1, -1, 99, 100_001, -987_654_321]) {
      expect(parseMajorToMinor(formatMajorInput(money(minor, 'CZK')), 'CZK')).toBe(minor);
    }
  });
});

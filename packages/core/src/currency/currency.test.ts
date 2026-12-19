import { describe, expect, it } from 'vitest';
import { convertMinor, formatRateMilli, parseCnbDaily, parseRateMilli, tableFor } from './currency';
import type { RateTable } from './currency';

// Вымышленные курсы, формат как у ČNB.
const SAMPLE_EN = `05 Mar 2026 #45
Country|Currency|Amount|Code|Rate
EMU|euro|1|EUR|25.000
Hungary|forint|100|HUF|6.500
Japan|yen|100|JPY|16.000
Brazil|real|1|BRL|4.100
USA|dollar|1|USD|20.000
`;

const SAMPLE_CS = `05.03.2026 #45\r\nzemě|měna|množství|kód|kurz\r\nEMU|euro|1|EUR|25,000\r\n`;

describe('parseCnbDaily', () => {
  it('английская версия: дата, курсы, неизвестные валюты пропускаются', () => {
    const table = parseCnbDaily(SAMPLE_EN);
    expect(table.date).toBe('2026-03-05');
    expect(table.rates).toContainEqual({ currency: 'EUR', amount: 1, rateMilli: 25000 });
    expect(table.rates).toContainEqual({ currency: 'HUF', amount: 100, rateMilli: 6500 });
    expect(table.rates.some((r) => (r.currency as string) === 'BRL')).toBe(false);
  });

  it('чешская версия с запятой и CRLF', () => {
    expect(parseCnbDaily(SAMPLE_CS)).toEqual({
      date: '2026-03-05',
      rates: [{ currency: 'EUR', amount: 1, rateMilli: 25000 }],
    });
  });

  it('мусор вместо файла — ошибка', () => {
    expect(() => parseCnbDaily('<html>')).toThrow();
  });
});

describe('parseRateMilli', () => {
  it('до трёх знаков, запятая или точка', () => {
    expect(parseRateMilli('25,1')).toBe(25100);
    expect(parseRateMilli('25.125')).toBe(25125);
    expect(parseRateMilli('25,1234')).toBeNull();
    expect(parseRateMilli('0')).toBeNull();
    expect(parseRateMilli('-1')).toBeNull();
    expect(formatRateMilli(25125)).toBe('25,125');
  });
});

describe('convertMinor', () => {
  const tables: RateTable[] = [parseCnbDaily(SAMPLE_EN)];

  it('в кроны и из крон, целочисленно', () => {
    expect(convertMinor(1000, 'EUR', 'CZK', tables, '2026-03-06')).toBe(25000);
    expect(convertMinor(-25000, 'CZK', 'EUR', tables, '2026-03-06')).toBe(-1000);
    expect(convertMinor(1000, 'JPY', 'CZK', tables, '2026-03-06')).toBe(16000);
    expect(convertMinor(100_00, 'HUF', 'CZK', tables, '2026-03-06')).toBe(650);
  });

  it('кросс-курс через кроны и округление половины от нуля', () => {
    expect(convertMinor(100, 'USD', 'EUR', tables, '2026-03-06')).toBe(80);
    expect(convertMinor(1, 'CZK', 'EUR', tables, '2026-03-06')).toBe(0);
    expect(convertMinor(2, 'CZK', 'EUR', tables, '2026-03-06')).toBe(0);
    expect(convertMinor(13, 'CZK', 'EUR', tables, '2026-03-06')).toBe(1);
  });

  it('нет курса — null; та же валюта — как есть', () => {
    expect(convertMinor(100, 'UAH', 'CZK', tables, '2026-03-06')).toBeNull();
    expect(convertMinor(100, 'UAH', 'UAH', [], '2026-03-06')).toBe(100);
    expect(convertMinor(100, 'EUR', 'CZK', [], '2026-03-06')).toBeNull();
  });
});

describe('tableFor', () => {
  const t = (date: string): RateTable => ({ date, rates: [] });
  it('последняя не позже даты, иначе самая ранняя', () => {
    const tables = [t('2026-03-02'), t('2026-03-05'), t('2026-03-04')];
    expect(tableFor(tables, '2026-03-07')?.date).toBe('2026-03-05');
    expect(tableFor(tables, '2026-03-04')?.date).toBe('2026-03-04');
    expect(tableFor(tables, '2026-01-01')?.date).toBe('2026-03-02');
    expect(tableFor([], '2026-01-01')).toBeNull();
  });
});

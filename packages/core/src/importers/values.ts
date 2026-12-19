import { isCurrencyCode, minorExponent } from '../money/money';
import type { CurrencyCode } from '../money/money';

/*
 * Суммы и даты в том виде, как их пишут банки.
 * Spořitelna: «-1 234,50», «10.12.2026». Raiffeisen: «-1234.50», «1. 11. 2026».
 * XLSX: число «-1234.5» и дата числом Excel.
 */

/**
 * Сумма из выписки в минимальных единицах. Понимает пробелы и точки как разделители тысяч,
 * запятую и точку как десятичный разделитель, минус в начале или в конце, код валюты рядом.
 * Не похоже на сумму — null.
 */
export function parseStatementAmount(raw: string, currency: CurrencyCode): number | null {
  let text = raw
    .replace(/[\s\u00a0\u202f']/g, '')
    .replace(/[A-Za-z\u00c0-\u017f€$£¥₴]+\.?/g, '')
    .replace(/−/g, '-');
  if (text === '') return null;
  let sign = 1;
  if (text.startsWith('+')) text = text.slice(1);
  if (text.startsWith('-')) {
    sign = -1;
    text = text.slice(1);
  } else if (text.endsWith('-')) {
    sign = -1;
    text = text.slice(0, -1);
  }
  if (!/^[\d.,]+$/.test(text)) return null;

  const lastComma = text.lastIndexOf(',');
  const lastDot = text.lastIndexOf('.');
  let whole = text;
  let fraction = '';
  const split = (at: number) => {
    whole = text.slice(0, at);
    fraction = text.slice(at + 1);
  };
  if (lastComma >= 0 && lastDot >= 0) split(Math.max(lastComma, lastDot));
  else if (lastComma >= 0 || lastDot >= 0) {
    const at = Math.max(lastComma, lastDot);
    const sep = text[at];
    const tail = text.length - at - 1;
    const single = text.indexOf(sep as string) === at;
    // «1.000» или «1,000» с ровно тремя цифрами после единственного разделителя — тысячи.
    if (!(single && tail === 3 && minorExponent(currency) < 3)) split(at);
  }
  whole = whole.replace(/[.,]/g, '');
  if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction) || whole + fraction === '') return null;
  const exponent = minorExponent(currency);
  const trimmed = fraction.replace(/0+$/, '');
  if (trimmed.length > exponent) return null;
  const minor =
    Number(whole || '0') * 10 ** exponent +
    Number(fraction.padEnd(exponent, '0').slice(0, exponent) || '0');
  if (!Number.isSafeInteger(minor)) return null;
  return sign * minor;
}

/** Дата из выписки → YYYY-MM-DD. Понимает 10.12.2026, 1. 11. 2026, 2026-12-10, 10/12/2026, число Excel. */
export function parseStatementDate(raw: string): string | null {
  const text = raw.trim();
  let m = /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\s.*)?$/.exec(text);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(text);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  if (/^\d{5}(\.\d+)?$/.test(text)) return excelSerialDate(Number(text));
  return null;
}

/** Дата числом Excel (дни с 1899-12-30). */
export function excelSerialDate(serial: number): string | null {
  if (!(serial > 20000 && serial < 80000)) return null;
  const ms = Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000;
  const d = new Date(ms);
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** DDMMYY (GPC) → YYYY-MM-DD, век 2000. */
export function parseDdMmYy(raw: string): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})$/.exec(raw.trim());
  if (!m) return null;
  return iso(2000 + Number(m[3]), Number(m[2]), Number(m[1]));
}

function iso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > last) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** «CZK», «czk», «Kč» → код валюты. */
export function parseCurrency(raw: string | undefined): CurrencyCode | null {
  const text = (raw ?? '').trim().toUpperCase();
  if (text === 'KČ' || text === 'KC') return 'CZK';
  return isCurrencyCode(text) ? text : null;
}

const NUMERIC_CURRENCIES: Record<string, CurrencyCode> = {
  '203': 'CZK',
  '978': 'EUR',
  '840': 'USD',
  '826': 'GBP',
  '985': 'PLN',
  '980': 'UAH',
  '756': 'CHF',
  '392': 'JPY',
  '348': 'HUF',
};

/** Числовой код ISO 4217 (GPC: «0203») → код валюты. */
export function currencyFromNumeric(raw: string): CurrencyCode | null {
  return NUMERIC_CURRENCIES[String(Number(raw.trim()))] ?? null;
}

/** Последние 4 цифры номера карты из «**** **** **** 1234» или «123456******1234». */
export function cardLast4(raw: string | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

/**
 * Номер счёта из «19-1234567805/0800», «000019-1234567805», «CZ65 0800 0000 1920 0014 5399».
 * Возвращает номер без ведущих нулей (с префиксом через дефис) и код банка, если он есть.
 */
export function parseOwnAccount(raw: string | undefined): {
  accountNumber: string | null;
  bankCode: string | null;
  iban: string | null;
} {
  const text = (raw ?? '').replace(/\s/g, '').toUpperCase();
  if (text === '') return { accountNumber: null, bankCode: null, iban: null };
  const iban = /^CZ\d{22}$/.exec(text);
  if (iban) {
    const body = text.slice(4);
    return {
      bankCode: body.slice(0, 4),
      accountNumber: joinAccount(body.slice(4, 10), body.slice(10)),
      iban: text,
    };
  }
  const m = /^(?:(\d{1,6})-)?(\d{2,10})(?:\/(\d{4}))?$/.exec(text);
  if (m)
    return {
      accountNumber: joinAccount(m[1] ?? '', m[2] ?? ''),
      bankCode: m[3] ?? null,
      iban: null,
    };
  const digits = /^\d{16}$/.exec(text);
  if (digits)
    return {
      accountNumber: joinAccount(text.slice(0, 6), text.slice(6)),
      bankCode: null,
      iban: null,
    };
  return { accountNumber: null, bankCode: null, iban: null };
}

export function joinAccount(prefix: string, number: string): string | null {
  const p = prefix.replace(/^0+/, '');
  const n = number.replace(/^0+/, '');
  if (n === '') return null;
  return p ? `${p}-${n}` : n;
}

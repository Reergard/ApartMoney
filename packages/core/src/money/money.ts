export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

/** ISO 4217. Хранится рядом с суммой, сама сумма — целые минимальные единицы. */
export type CurrencyCode = 'CZK' | 'EUR' | 'USD' | 'GBP' | 'PLN' | 'UAH' | 'CHF' | 'JPY' | 'HUF';

const EXPONENTS: Readonly<Record<CurrencyCode, number>> = {
  CZK: 2,
  EUR: 2,
  USD: 2,
  GBP: 2,
  PLN: 2,
  UAH: 2,
  CHF: 2,
  JPY: 0,
  HUF: 2,
};

const SYMBOLS: Readonly<Record<CurrencyCode, string>> = {
  CZK: 'Kč',
  EUR: '€',
  USD: '$',
  GBP: '£',
  PLN: 'zł',
  UAH: '₴',
  CHF: 'CHF',
  JPY: '¥',
  HUF: 'Ft',
};

/** В этих валютах десятичный разделитель — запятая, тысячи — точка. */
const COMMA_DECIMAL: ReadonlySet<CurrencyCode> = new Set(['CZK', 'EUR', 'PLN', 'UAH', 'CHF', 'HUF']);

export function isCurrencyCode(value: string): value is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(EXPONENTS, value);
}

export function assertCurrency(value: string): CurrencyCode {
  if (!isCurrencyCode(value)) {
    throw new MoneyError(`Неизвестная валюта: ${value}`);
  }
  return value;
}

/** Все поддерживаемые валюты, в порядке для списка выбора. */
export const CURRENCY_CODES: readonly CurrencyCode[] = Object.keys(EXPONENTS) as CurrencyCode[];

/** Знак валюты для экрана: Kč, €, $… */
export function currencySymbol(currency: CurrencyCode): string {
  return SYMBOLS[currency];
}

export function minorExponent(currency: CurrencyCode): number {
  return EXPONENTS[currency];
}

export function usesCommaDecimal(currency: CurrencyCode): boolean {
  return COMMA_DECIMAL.has(currency);
}

export type Money = {
  readonly amountMinor: number;
  readonly currency: CurrencyCode;
};

export type RoundingMode = 'floor' | 'halfAwayFromZero';

export function money(amountMinor: number, currency: CurrencyCode): Money {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new MoneyError('Сумма должна быть целым числом в безопасном диапазоне');
  }
  return { amountMinor, currency };
}

export function zero(currency: CurrencyCode): Money {
  return { amountMinor: 0, currency };
}

function assertSameCurrency(left: Money, right: Money): void {
  if (left.currency !== right.currency) {
    throw new MoneyError(`Разные валюты: ${left.currency} и ${right.currency}`);
  }
}

function checked(amountMinor: number, currency: CurrencyCode): Money {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new MoneyError('Переполнение при операции с деньгами');
  }
  return { amountMinor, currency };
}

export function add(left: Money, right: Money): Money {
  assertSameCurrency(left, right);
  return checked(left.amountMinor + right.amountMinor, left.currency);
}

export function subtract(left: Money, right: Money): Money {
  assertSameCurrency(left, right);
  return checked(left.amountMinor - right.amountMinor, left.currency);
}

export function negate(value: Money): Money {
  return checked(-value.amountMinor, value.currency);
}

export function multiply(value: Money, factor: number): Money {
  if (!Number.isSafeInteger(factor)) {
    throw new MoneyError('Множитель должен быть целым числом');
  }
  return checked(value.amountMinor * factor, value.currency);
}

export function sum(values: readonly Money[], currency: CurrencyCode): Money {
  return values.reduce((total, item) => add(total, item), zero(currency));
}

export function compare(left: Money, right: Money): -1 | 0 | 1 {
  assertSameCurrency(left, right);
  if (left.amountMinor < right.amountMinor) return -1;
  if (left.amountMinor > right.amountMinor) return 1;
  return 0;
}

export function isZero(value: Money): boolean {
  return value.amountMinor === 0;
}

export function isNegative(value: Money): boolean {
  return value.amountMinor < 0;
}

export function isPositive(value: Money): boolean {
  return value.amountMinor > 0;
}

export function abs(value: Money): Money {
  return value.amountMinor < 0 ? negate(value) : value;
}

/**
 * Деление на положительное целое.
 * `floor` — к минус бесконечности. `halfAwayFromZero` — половина уходит от нуля.
 */
export function divide(value: Money, divisor: number, mode: RoundingMode = 'halfAwayFromZero'): Money {
  if (!Number.isSafeInteger(divisor) || divisor <= 0) {
    throw new MoneyError('Делитель должен быть положительным целым');
  }
  const negative = value.amountMinor < 0;
  const magnitude = Math.abs(value.amountMinor);
  const quotient = Math.floor(magnitude / divisor);
  const remainder = magnitude % divisor;
  let rounded = quotient;
  if (mode === 'halfAwayFromZero' && remainder * 2 >= divisor) {
    rounded = quotient + 1;
  }
  if (mode === 'floor' && negative && remainder !== 0) {
    rounded = quotient + 1;
  }
  const signed = negative ? -rounded : rounded;
  return checked(signed, value.currency);
}

/** Делит сумму на части без потери минимальной единицы. Первые части получают лишнюю единицу. */
export function allocate(value: Money, parts: number): Money[] {
  if (!Number.isSafeInteger(parts) || parts <= 0) {
    throw new MoneyError('Число частей должно быть положительным целым');
  }
  const negative = value.amountMinor < 0;
  const magnitude = abs(value);
  const base = divide(magnitude, parts, 'floor');
  let leftover = magnitude.amountMinor - multiply(base, parts).amountMinor;
  const shares: Money[] = [];
  for (let index = 0; index < parts; index += 1) {
    const extra = leftover > 0 ? 1 : 0;
    const share = base.amountMinor + extra;
    shares.push(checked(negative ? -share : share, value.currency));
    if (leftover > 0) leftover -= 1;
  }
  return shares;
}

function splitMajorInput(raw: string, currency: CurrencyCode): { whole: string; fraction: string } {
  let source = raw.trim().replace(/[\s\u00a0\u202f]/g, '');
  if (source.startsWith('+')) source = source.slice(1);
  if (source.length === 0) throw new MoneyError('Пустая сумма');

  const commaDecimal = usesCommaDecimal(currency);
  const decimalSep = commaDecimal ? ',' : '.';
  const thousandSep = commaDecimal ? '.' : ',';

  if (source.includes(decimalSep)) {
    source = source.split(thousandSep).join('');
  } else if (source.includes(thousandSep)) {
    const chunks = source.split(thousandSep);
    const tail = chunks[chunks.length - 1] ?? '';
    const singleGroupLooksDecimal = chunks.length === 2 && tail.length > 0 && tail.length !== 3;
    if (singleGroupLooksDecimal) {
      source = `${chunks[0]}${decimalSep}${tail}`;
    } else {
      source = chunks.join('');
    }
  }

  const pieces = source.split(decimalSep);
  if (pieces.length > 2) throw new MoneyError(`Не удалось разобрать сумму: ${raw}`);
  const whole = pieces[0] ?? '';
  const fraction = pieces[1] ?? '';
  if (!/^\d+$/.test(whole) || whole.length > 15 || (fraction !== '' && !/^\d+$/.test(fraction))) {
    throw new MoneyError(`Не удалось разобрать сумму: ${raw}`);
  }
  return { whole, fraction };
}

function roundFraction(fractionDigits: string, exponent: number): { carry: number; fraction: number } {
  if (exponent === 0) {
    const probe = fractionDigits[0] ?? '0';
    return { carry: probe >= '5' ? 1 : 0, fraction: 0 };
  }
  const padded = `${fractionDigits}${'0'.repeat(exponent + 1)}`.slice(0, exponent + 1);
  const kept = padded.slice(0, exponent);
  const next = padded[exponent] ?? '0';
  let fraction = Number(kept);
  if (next >= '5') fraction += 1;
  const scale = 10 ** exponent;
  if (fraction >= scale) return { carry: 1, fraction: 0 };
  return { carry: 0, fraction };
}

/** Разбирает сумму в основных единицах («1 234,56») в целые минимальные единицы. Float не используется. */
export function parseMajorToMinor(raw: string, currency: CurrencyCode): number {
  const trimmed = raw.trim();
  let sign = 1;
  let body = trimmed;
  if (body.startsWith('-') || body.startsWith('−')) {
    sign = -1;
    body = body.slice(1);
  }
  const { whole, fraction } = splitMajorInput(body, currency);
  const exponent = minorExponent(currency);
  const scale = 10 ** exponent;
  const wholeMinor = Number(whole) * scale;
  if (!Number.isSafeInteger(wholeMinor)) throw new MoneyError('Сумма слишком большая');
  const rounded = roundFraction(fraction, exponent);
  const minor = wholeMinor + rounded.carry * scale + rounded.fraction;
  if (!Number.isSafeInteger(minor)) throw new MoneyError('Сумма слишком большая');
  return sign * minor;
}

export function parseMajor(raw: string, currency: CurrencyCode): Money {
  return money(parseMajorToMinor(raw, currency), currency);
}

/** Сумма для поля ввода: без символа и пробелов, обратно читается `parseMajorToMinor`. */
export function formatMajorInput(value: Money): string {
  const exponent = minorExponent(value.currency);
  const sign = value.amountMinor < 0 ? '-' : '';
  const magnitude = Math.abs(value.amountMinor);
  const scale = 10 ** exponent;
  const whole = Math.floor(magnitude / scale);
  const fraction = magnitude % scale;
  if (exponent === 0 || fraction === 0) return `${sign}${whole}`;
  const decimal = usesCommaDecimal(value.currency) ? ',' : '.';
  return `${sign}${whole}${decimal}${String(fraction).padStart(exponent, '0')}`;
}

/** Строка для экрана. Считается из целых, без float. */
export function formatMoney(value: Money): string {
  const exponent = minorExponent(value.currency);
  const sign = value.amountMinor < 0 ? '−' : '';
  const magnitude = Math.abs(value.amountMinor);
  const scale = 10 ** exponent;
  const whole = Math.floor(magnitude / scale);
  const fraction = magnitude % scale;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const decimal = usesCommaDecimal(value.currency) ? ',' : '.';
  const fractionText = exponent === 0 ? '' : `${decimal}${String(fraction).padStart(exponent, '0')}`;
  return `${sign}${grouped}${fractionText}\u00a0${SYMBOLS[value.currency]}`;
}

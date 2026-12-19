import { isCurrencyCode, minorExponent } from '../money/money';
import type { CurrencyCode } from '../money/money';

/*
 * Курсы валют по дате. Источник — ежедневный курс ČNB: сколько крон стоят `amount` единиц валюты.
 * Курс хранится целым числом в тысячных долях кроны (у ČNB три знака после запятой), без float.
 * Пересчёт между двумя валютами идёт через кроны.
 */

export type ExchangeRate = {
  currency: CurrencyCode;
  /** За сколько единиц валюты указан курс (у JPY и HUF — 100). */
  amount: number;
  /** Сколько тысячных долей кроны стоят `amount` единиц валюты. 25,125 Kč → 25125. */
  rateMilli: number;
};

/** Курсы на один день. */
export type RateTable = {
  /** Дата курса YYYY-MM-DD. В выходные ČNB курс не объявляет, действует последний. */
  date: string;
  rates: readonly ExchangeRate[];
};

export class CurrencyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CurrencyError';
  }
}

const CZK_RATE: ExchangeRate = { currency: 'CZK', amount: 1, rateMilli: 1000 };

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/**
 * Разбирает файл ČNB `daily.txt` (английская или чешская версия).
 * Первая строка — дата («19.12.2026 #245» или «19 Dec 2026 #245»), вторая — заголовок,
 * дальше «Страна|валюта|количество|код|курс». Валюты, которых нет в приложении, пропускаются.
 */
export function parseCnbDaily(text: string): RateTable {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (lines.length < 2) throw new CurrencyError('Пустой файл курсов');
  const date = parseCnbDate(lines[0] ?? '');
  const rates: ExchangeRate[] = [];
  for (const line of lines.slice(2)) {
    const parts = line.split('|');
    if (parts.length !== 5) continue;
    const [, , amountRaw = '', code = '', rateRaw = ''] = parts;
    if (!isCurrencyCode(code) || code === 'CZK') continue;
    const amount = Number(amountRaw);
    if (!Number.isSafeInteger(amount) || amount <= 0) continue;
    const rateMilli = parseRateMilli(rateRaw);
    if (rateMilli === null) continue;
    rates.push({ currency: code, amount, rateMilli });
  }
  if (rates.length === 0) throw new CurrencyError('В файле нет курсов');
  return { date, rates };
}

function parseCnbDate(line: string): string {
  const head = line.split('#')[0]?.trim() ?? '';
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(head);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2})[ .]+([A-Za-z]{3})[ .]+(\d{4})$/.exec(head);
  const month = m ? MONTHS[(m[2] ?? '').toLowerCase()] : undefined;
  if (m && month) return iso(Number(m[3]), month, Number(m[1]));
  throw new CurrencyError('Не удалось прочитать дату курса');
}

function iso(year: number, month: number, day: number): string {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new CurrencyError('Не удалось прочитать дату курса');
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * «25,125» или «25.125» → 25125 тысячных. Не больше трёх знаков после разделителя.
 * Пустая строка, ноль и минус — null.
 */
export function parseRateMilli(raw: string): number | null {
  const text = raw.trim().replace(/\s/g, '').replace(',', '.');
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(text);
  if (!m) return null;
  const whole = Number(m[1]);
  const fraction = Number((m[2] ?? '').padEnd(3, '0'));
  const value = whole * 1000 + fraction;
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** 25125 → «25,125». */
export function formatRateMilli(rateMilli: number): string {
  const whole = Math.floor(rateMilli / 1000);
  const fraction = String(rateMilli % 1000).padStart(3, '0');
  return `${whole},${fraction}`;
}

/**
 * Таблица, действующая на дату: последняя с датой не позже нужной.
 * Если все таблицы позже (операция старше первого скачанного курса), берётся самая ранняя —
 * приблизительный пересчёт лучше, чем никакого.
 */
export function tableFor(tables: readonly RateTable[], date: string): RateTable | null {
  let best: RateTable | null = null;
  let earliest: RateTable | null = null;
  for (const table of tables) {
    if (table.date <= date && (best === null || table.date > best.date)) best = table;
    if (earliest === null || table.date < earliest.date) earliest = table;
  }
  return best ?? earliest;
}

function rateIn(table: RateTable | null, currency: CurrencyCode): ExchangeRate | null {
  if (currency === 'CZK') return CZK_RATE;
  return table?.rates.find((r) => r.currency === currency) ?? null;
}

/**
 * Пересчитывает сумму из одной валюты в другую по курсам на дату.
 * Целочисленно (BigInt), половина округляется от нуля. Нет курса — null.
 */
export function convertMinor(
  amountMinor: number,
  from: CurrencyCode,
  to: CurrencyCode,
  tables: readonly RateTable[],
  date: string,
): number | null {
  if (from === to) return amountMinor;
  const table = tableFor(tables, date);
  const rateFrom = rateIn(table, from);
  const rateTo = rateIn(table, to);
  if (rateFrom === null || rateTo === null) return null;

  const numerator =
    BigInt(Math.abs(amountMinor)) *
    BigInt(rateFrom.rateMilli) *
    BigInt(rateTo.amount) *
    10n ** BigInt(minorExponent(to));
  const denominator =
    10n ** BigInt(minorExponent(from)) * BigInt(rateFrom.amount) * BigInt(rateTo.rateMilli);
  let result = numerator / denominator;
  if ((numerator % denominator) * 2n >= denominator) result += 1n;
  const value = Number(result);
  if (!Number.isSafeInteger(value)) throw new CurrencyError('Сумма слишком большая');
  return amountMinor < 0 ? -value : value;
}

/** Валюты, для которых нужен курс, чтобы показать суммы в основной валюте. */
export function currenciesNeedingRates(
  used: Iterable<CurrencyCode>,
  base: CurrencyCode,
): CurrencyCode[] {
  return [...new Set(used)].filter((c) => c !== base).sort();
}

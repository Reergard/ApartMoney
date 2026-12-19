import type { CurrencyCode } from '../money/money';
import { bankIdForCode } from '../accounts/czechAccount';
import type { BankId } from '../types/account';
import { emptyHint, ImportError } from './types';
import type { ImportedRow, ParsedStatement, StatementBalance } from './types';
import {
  cardLast4,
  parseCurrency,
  parseOwnAccount,
  parseStatementAmount,
  parseStatementDate,
} from './values';

/*
 * PDF — запасной путь. Текст из PDF достаёт приложение (pdf.js) и передаёт сюда строками.
 * Разбор по эвристике: строка операции начинается с даты и заканчивается суммой.
 * Следующие строки без даты дописываются к описанию. Каждая строка из PDF
 * помечается «проверь», и экран проверки обязателен.
 */

const DATE_AT_START = /^(\d{1,2}\.\s?\d{1,2}\.\s?\d{4})\b/;
const AMOUNT = /[-−+]?\d{1,3}(?:[ \u00a0]\d{3})*(?:[.,]\d{2})|[-−+]?\d+[.,]\d{2}/g;
const CLOSING =
  /(konečný zůstatek|konecny zustatek|konečný stav|konecny stav|závěrečný zůstatek|nový zůstatek|zůstatek ke dni|zůstatek na konci|closing balance|final balance|ending balance)/i;
const HAS_AMOUNT = new RegExp(AMOUNT.source);
/** Место оплаты картой: «Продавец; Город; CZE». */
const PLACE = /^([^;]+);\s*([^;]*);\s*[A-Z]{3}$/;
/** Тип операции — не описание, а категория банка. */
const GENERIC =
  /^(platba( kartou| na internetu)?|jednorázová úhrada|příchozí úhrada|odchozí úhrada|trvalý příkaz|inkaso|výběr( z bankomatu| hotovosti)?|vklad|poplatek|úrok|převod|card payment|payment)$/i;
/** Служебные ячейки: даты, символы KS/VS/SS, коды операций, суммы, валюта. */
const NOISE =
  /^(\d{1,2}\.\s?\d{1,2}\.\s?\d{4}|(KS|VS|SS)\s*:?.*|\d+|[-−+]?[\d \u00a0]+[.,]\d{2}( [A-Z]{3})?|[A-Z]{3}|\d+(\/\d{4})?)$/;
/** Строка заголовков таблицы (повторяется на каждой странице). */
const HEADER = /(kód transakce|kod transakce|název protiúčtu|datum provedení|číslo protiúčtu)/i;
const DATE_ANY = /\d{1,2}\.\s?\d{1,2}\.\s?\d{4}/g;
/** Строка с периодом выписки: «Období: 1. 11. 2026 – 30. 11. 2026», «za období od … do …». */
const PERIOD = /(období|obdobi|period|výpis za|vypis za|ke dni|do\s+\d)/i;

/** Банк по названию в тексте, если номер счёта с кодом банка не нашёлся. */
const BANK_NAMES: readonly [RegExp, BankId][] = [
  [/raiffeisen/i, 'raiffeisen'],
  [/(česká spořitelna|ceska sporitelna|george)/i, 'ceska_sporitelna'],
  [/(čsob|csob|československá obchodní)/i, 'csob'],
  [/(komerční banka|komercni banka)/i, 'komercni'],
  [/moneta money bank/i, 'moneta'],
  [/unicredit/i, 'unicredit'],
  [/fio banka/i, 'fio'],
  [/air bank/i, 'air'],
  [/mbank/i, 'mbank'],
];

function bankFromText(text: string): BankId | 'unknown' {
  return BANK_NAMES.find(([pattern]) => pattern.test(text))?.[1] ?? 'unknown';
}

function cells(raw: string): string[] {
  return raw
    .split('|')
    .map((c) => c.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function clean(raw: string): string {
  return raw
    .replace(/\s*\|\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function key(cell: string): string {
  return cell.toLowerCase().replace(/\s+/g, ' ').trim();
}

function lastAmount(text: string, currency: CurrencyCode): number | null {
  const found = text.replace(DATE_ANY, ' ').match(AMOUNT);
  return found ? parseStatementAmount(found.at(-1) ?? '', currency) : null;
}

function lastDate(text: string): string | null {
  const found = text.match(DATE_ANY);
  return found ? parseStatementDate(found.at(-1) ?? '') : null;
}

/**
 * Конечный остаток. Бывает в трёх видах:
 * «Konečný zůstatek: 12 345.67 CZK» — сумма в той же строке;
 * «Konečný zůstatek» и сумма строкой ниже;
 * таблица итогов: строка заголовков (… | Konečný zůstatek) и строка сумм под ней — берём ту же колонку.
 * Дата — из той же строки, иначе конец периода выписки, иначе последняя дата операции.
 */
function findClosing(
  lines: readonly string[],
  currency: CurrencyCode,
  rows: readonly ImportedRow[],
): StatementBalance | null {
  let amount: number | null = null;
  let date: string | null = null;
  for (let i = 0; i < lines.length && amount === null; i++) {
    const raw = lines[i] ?? '';
    if (!CLOSING.test(raw)) continue;
    const parts = cells(raw);
    const k = parts.findIndex((c) => CLOSING.test(c));
    const own = parts.slice(k).join(' ');
    amount = lastAmount(own, currency);
    date = lastDate(own);
    if (amount !== null) break;
    for (let j = i + 1; j < Math.min(lines.length, i + 4) && amount === null; j++) {
      const next = cells(lines[j] ?? '');
      if (!next.some((c) => HAS_AMOUNT.test(c))) continue;
      const cell = next.length === parts.length ? next[k] : next.join(' ');
      amount = lastAmount(cell ?? '', currency);
    }
  }
  if (amount === null) return null;
  if (!date) {
    const period = lines.find((l) => PERIOD.test(l) && (l.match(DATE_ANY)?.length ?? 0) >= 1);
    date = period ? lastDate(period) : null;
  }
  if (!date)
    date = rows.reduce<string | null>(
      (max, r) => (max && max > r.bookedOn ? max : r.bookedOn),
      null,
    );
  return date ? { amountMinor: amount, currency, date } : null;
}

export function importPdfLines(
  lines: readonly string[],
  fallbackCurrency: CurrencyCode = 'CZK',
): ParsedStatement {
  const text = lines.join('\n');
  if (text.trim() === '')
    throw new ImportError('В PDF нет текста — похоже на скан. Скачай выписку в CSV или XLSX');
  const currency =
    parseCurrency(/\b(CZK|EUR|USD|GBP|PLN|CHF)\b/.exec(text)?.[1]) ?? fallbackCurrency;

  const hint = emptyHint();
  const accountMatch = /\b((?:\d{1,6}-)?\d{2,10}\/\d{4})\b/.exec(text);
  if (accountMatch) Object.assign(hint, parseOwnAccount(accountMatch[1]));
  const bank = hint.bankCode ? bankIdForCode(hint.bankCode) : bankFromText(text);

  // 1. Начало операции — строка с датой в начале и суммой в конце. Следующие строки
  //    без такого начала (вторая дата, символы, карта, место) относятся к ней.
  type Block = { line: number; bookedOn: string; amountMinor: number; cells: string[] };
  const blocks: Block[] = [];
  let open: Block | null = null;
  let afterStart = false;
  lines.forEach((raw, index) => {
    const line = clean(raw);
    if (line === '') return;
    if (CLOSING.test(line) || HEADER.test(line)) {
      open = null;
      afterStart = false;
      return;
    }
    const dateMatch = DATE_AT_START.exec(line);
    const amounts = line.match(AMOUNT);
    // Вторая строка блока с суммой в другой валюте (исходная сумма покупки) — не новая операция.
    const foreign = /(\d[.,]\d{2})\s*([A-Z]{3})\s*$/.exec(line)?.[2];
    const secondLine = afterStart && foreign !== undefined && foreign !== currency;
    if (dateMatch && amounts && amounts.length > 0 && !secondLine) {
      const bookedOn = parseStatementDate(dateMatch[1] ?? '');
      const amountText = amounts.at(-1) ?? '';
      const amountMinor = parseStatementAmount(amountText, currency);
      if (bookedOn && amountMinor !== null) {
        // Сумма в ячейках отсеется как служебная (NOISE).
        const rest = raw.slice(raw.indexOf(dateMatch[1] ?? '') + (dateMatch[1] ?? '').length);
        open = { line: index + 1, bookedOn, amountMinor, cells: cells(rest) };
        blocks.push(open);
        afterStart = true;
        return;
      }
    }
    afterStart = false;
    const current: Block | null = open;
    if (current && current.cells.length < 40 && line.length < 160) {
      current.cells.push(...cells(raw));
    } else {
      open = null;
    }
  });

  // 2. Повторяющиеся во многих операциях ячейки — имя владельца счёта и т. п., не описание.
  const seen = new Map<string, number>();
  for (const block of blocks) {
    for (const cell of new Set(block.cells.map(key))) seen.set(cell, (seen.get(cell) ?? 0) + 1);
  }
  const repeated = (cell: string) => {
    const n = seen.get(key(cell)) ?? 0;
    return blocks.length >= 4 && n >= 3 && n / blocks.length >= 0.4 && !GENERIC.test(cell);
  };

  // 3. Описание: место из строки «Продавец; Город; CZE», иначе первые осмысленные ячейки.
  const rows: ImportedRow[] = blocks.map((block) => {
    let place: { merchant: string; city: string } | null = null;
    let card: string | null = null;
    const texts: string[] = [];
    for (const cell of block.cells) {
      const pk = /^PK:?\s*(\S+)/i.exec(cell);
      if (pk) {
        card = cardLast4(pk[1]);
        continue;
      }
      const m = PLACE.exec(cell);
      if (m && !place) {
        place = { merchant: (m[1] ?? '').trim(), city: (m[2] ?? '').trim() };
        continue;
      }
      if (NOISE.test(cell) || repeated(cell)) continue;
      if (!/\p{L}/u.test(cell)) continue;
      texts.push(cell);
    }
    const generic = texts.filter((t) => GENERIC.test(t));
    const specific = texts.filter((t) => !GENERIC.test(t));
    const found = place as { merchant: string; city: string } | null;
    const description = found
      ? found.merchant
      : [...new Set(specific)].slice(0, 2).join(' · ') || [...new Set(generic)].slice(-1).join('');
    return {
      line: block.line,
      bookedOn: block.bookedOn,
      amountMinor: block.amountMinor,
      currency,
      description,
      counterparty: found
        ? [found.merchant, found.city].filter(Boolean).join(', ')
        : (specific[0] ?? ''),
      externalId: null,
      bankCategory: generic[0] ?? null,
      cardLast4: card,
      doubts: ['Из PDF — сверь сумму и знак'],
    };
  });

  const closingBalance = findClosing(lines, currency, rows);

  if (rows.length === 0) {
    throw new ImportError(
      'В PDF не нашлось строк с датой и суммой. Лучше скачать выписку в CSV или XLSX',
    );
  }
  return { format: 'pdf', bank, account: hint, rows, skipped: [], closingBalance };
}

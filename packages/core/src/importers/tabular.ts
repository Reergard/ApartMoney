import type { CurrencyCode } from '../money/money';
import { bankIdForCode } from '../accounts/czechAccount';
import { normalizeHeader } from './text';
import { emptyHint, ImportError } from './types';
import type { ImportedRow, ParsedStatement, SkippedRow, StatementFormat } from './types';
import {
  cardLast4,
  parseCurrency,
  parseOwnAccount,
  parseStatementAmount,
  parseStatementDate,
} from './values';

/*
 * Выписка-таблица (CSV или XLSX) любого банка. Колонки ищутся по названию, а не по месту:
 * банк может добавить колонку или поменять порядок. Названия сравниваются без диакритики.
 * Список названий покрывает George (Česká spořitelna) и типичные экспорты других чешских банков;
 * новый банк — новые названия в списке.
 */

type Role =
  | 'date'
  | 'amount'
  | 'debit'
  | 'credit'
  | 'currency'
  | 'id'
  | 'counterparty'
  | 'counterAccount'
  | 'counterBank'
  | 'message'
  | 'category'
  | 'ownAccount'
  | 'card';

/** Названия колонок по ролям, по убыванию приоритета. Уже нормализованы (normalizeHeader). */
const ALIASES: Record<Role, readonly string[]> = {
  date: [
    'datum zauctovani',
    'zauctovano',
    'datum provedeni',
    'datum transakce',
    'datum',
    'booking date',
    'date',
  ],
  amount: [
    'castka',
    'zauctovana castka',
    'castka v mene uctu',
    'objem',
    'amount',
    'castka transakce',
  ],
  debit: ['debet', 'vydaj', 'odchozi castka', 'debit'],
  credit: ['kredit', 'prijem', 'prichozi castka', 'credit'],
  currency: ['mena', 'mena uctu', 'currency', 'mena transakce'],
  id: [
    'id transakce',
    'id pohybu',
    'identifikace transakce',
    'id operace',
    'transaction id',
    'reference banky',
    'cislo transakce',
  ],
  counterparty: [
    'nazev protiuctu',
    'nazev obchodnika',
    'nazev protistrany',
    'protistrana',
    'obchodnik',
    'counterparty',
    'nazev uctu protistrany',
  ],
  counterAccount: ['protiucet', 'cislo protiuctu', 'ucet protistrany'],
  counterBank: ['bankovni kod protiuctu', 'kod banky protiuctu', 'kod banky'],
  message: [
    'zprava pro me',
    'zprava pro prijemce',
    'zprava',
    'poznamka',
    'vlastni poznamka',
    'popis',
    'misto pouziti karty',
    'mesto',
    'typ transakce',
    'description',
  ],
  category: ['kategorie', 'kategorie transakce'],
  ownAccount: ['cislo uctu vlastnika', 'cislo uctu', 'vlastni ucet', 'iban uctu'],
  card: ['cislo karty', 'cislo virtualni karty', 'karta'],
};

const MULTI: ReadonlySet<Role> = new Set(['message']);

type Columns = Partial<Record<Role, number>> & { messages: number[] };

function mapColumns(header: readonly string[]): Columns {
  const names = header.map(normalizeHeader);
  const columns: Columns = { messages: [] };
  const used = new Set<number>();
  for (const role of Object.keys(ALIASES) as Role[]) {
    if (MULTI.has(role)) continue;
    for (const alias of ALIASES[role]) {
      const index = names.findIndex((n, i) => n === alias && !used.has(i));
      if (index >= 0) {
        columns[role] = index;
        used.add(index);
        break;
      }
    }
  }
  for (const alias of ALIASES.message) {
    names.forEach((n, i) => {
      if (n === alias && !used.has(i)) {
        columns.messages.push(i);
        used.add(i);
      }
    });
  }
  return columns;
}

function isHeader(columns: Columns): boolean {
  return (
    columns.date !== undefined &&
    (columns.amount !== undefined || (columns.debit !== undefined && columns.credit !== undefined))
  );
}

/** Банк по названиям колонок: набор George узнаётся сразу. */
function bankFromHeader(header: readonly string[]): 'ceska_sporitelna' | null {
  const names = new Set(header.map(normalizeHeader));
  return names.has('nazev uctu vlastnika') &&
    names.has('id transakce') &&
    names.has('datum zauctovani')
    ? 'ceska_sporitelna'
    : null;
}

export function importTable(
  table: readonly (readonly string[])[],
  format: StatementFormat,
  fallbackCurrency: CurrencyCode = 'CZK',
): ParsedStatement {
  const headerIndex = table.slice(0, 40).findIndex((row) => isHeader(mapColumns(row)));
  if (headerIndex < 0) {
    throw new ImportError(
      'Не нашёл в таблице колонки с датой и суммой. Это точно выписка операций?',
    );
  }
  const header = table[headerIndex] ?? [];
  const cols = mapColumns(header);
  const cell = (row: readonly string[], role: Role) => {
    const i = cols[role];
    return i === undefined ? '' : (row[i] ?? '').trim();
  };

  const rows: ImportedRow[] = [];
  const skipped: SkippedRow[] = [];
  const hint = emptyHint();
  const cards = new Set<string>();

  table.slice(headerIndex + 1).forEach((row, offset) => {
    const line = headerIndex + offset + 2;
    const currency = parseCurrency(cell(row, 'currency')) ?? fallbackCurrency;
    const bookedOn = parseStatementDate(cell(row, 'date'));
    let amountMinor: number | null;
    if (cols.amount !== undefined)
      amountMinor = parseStatementAmount(cell(row, 'amount'), currency);
    else {
      const debit = parseStatementAmount(cell(row, 'debit'), currency);
      const credit = parseStatementAmount(cell(row, 'credit'), currency);
      amountMinor = debit === null && credit === null ? null : (credit ?? 0) - Math.abs(debit ?? 0);
    }
    if (bookedOn === null && amountMinor === null) {
      // Итоговые строки, пустые разделители — молча пропускаем, если в строке нет ни даты, ни суммы.
      if (row.some((c) => /\d/.test(c))) skipped.push({ line, reason: 'Нет даты и суммы' });
      return;
    }
    if (bookedOn === null) {
      skipped.push({ line, reason: 'Не удалось прочитать дату' });
      return;
    }
    if (amountMinor === null) {
      skipped.push({ line, reason: 'Не удалось прочитать сумму' });
      return;
    }

    const own = parseOwnAccount(cell(row, 'ownAccount'));
    if (own.accountNumber && !hint.accountNumber) {
      hint.accountNumber = own.accountNumber;
      hint.bankCode = own.bankCode;
      hint.iban = own.iban;
    }
    const card = cardLast4(cell(row, 'card'));
    if (card) cards.add(card);

    const counterparty = cell(row, 'counterparty');
    const counterAccount = cell(row, 'counterAccount');
    const counterBank = cell(row, 'counterBank');
    const parts = [counterparty, ...cols.messages.map((i) => (row[i] ?? '').trim())];
    if (!counterparty && counterAccount)
      parts.unshift(counterBank ? `${counterAccount}/${counterBank}` : counterAccount);
    const description = unique(parts).join(' · ');

    const doubts: string[] = [];
    if (amountMinor === 0) doubts.push('Сумма 0');
    rows.push({
      line,
      bookedOn,
      amountMinor,
      currency,
      description,
      counterparty,
      externalId: cell(row, 'id') || null,
      bankCategory: cell(row, 'category') || null,
      cardLast4: card,
      doubts,
    });
  });

  if (cards.size === 1 && !hint.accountNumber) hint.cardLast4 = [...cards][0] ?? null;
  const bank = bankFromHeader(header) ?? (hint.bankCode ? bankIdForCode(hint.bankCode) : 'unknown');
  return { format, bank, account: hint, rows, skipped, closingBalance: null };
}

function unique(parts: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = p.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    // Не повторяем кусок, который целиком уже есть в описании.
    if (out.some((o) => o.toLowerCase().includes(key))) continue;
    seen.add(key);
    out.push(p.trim());
  }
  return out;
}

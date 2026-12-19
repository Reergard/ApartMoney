import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  bankCodeFor,
  defaultSelection,
  detectFileKind,
  formatAccountNumber,
  formatMajorInput,
  money,
  ImportError,
  matchAccount,
  parseStatementFile,
  reviewRows,
  statementOwner,
  todayIso,
} from '@apartmoney/core';
import type {
  Account,
  BankId,
  CurrencyCode,
  Id,
  ParsedStatement,
  ReviewedRow,
  StatementBalance,
  StatementOwner,
  Transaction,
} from '@apartmoney/core';
import type { Database } from '../db';
import type { PickedFile } from '../import/pickFile';
import type { AccountDraft } from './accounts.service';
import { useDatabase } from './databaseContext';
import { bankName } from './onboarding.service';
import { queryKeys } from './queryKeys';

/*
 * Импорт выписки: файл → разбор (core) → проверка человеком → запись.
 * Ничего не пишется, пока человек не нажал «Сохранить» на экране проверки.
 */

/** Разбирает файл. PDF сначала читается pdf.js (модуль грузится только для PDF). */
export async function readStatement(
  file: PickedFile,
  fallbackCurrency: CurrencyCode,
): Promise<ParsedStatement> {
  if (file.bytes.length === 0) throw new ImportError('Файл пустой');
  if (detectFileKind(file.bytes) === 'pdf') {
    const { readPdfLines } = await import('../import/pdfLines');
    const pdfLines = await readPdfLines(file.bytes);
    return parseStatementFile({ bytes: file.bytes, pdfLines }, fallbackCurrency);
  }
  return parseStatementFile({ bytes: file.bytes }, fallbackCurrency);
}

/** Чья выписка: свой счёт, чужой банк или чужой счёт в своём банке (решает core). */
export function ownerOf(parsed: ParsedStatement, accounts: readonly Account[]): StatementOwner {
  return statementOwner(parsed, accounts);
}

/** Как назвать банк выписки: по имени или по коду, если банк не из списка. */
export function statementBankName(parsed: ParsedStatement, bank: BankId): string {
  if (bank !== 'other') return bankName(bank);
  return parsed.account.bankCode ? `банк с кодом ${parsed.account.bankCode}` : 'другой банк';
}

/** Номер счёта или карты из выписки для экрана, '' если его нет. */
export function statementAccountLabel(parsed: ParsedStatement): string {
  const { accountNumber, bankCode, cardLast4 } = parsed.account;
  if (accountNumber) return formatAccountNumber(accountNumber, bankCode ?? '');
  return cardLast4 ? `карта ··${cardLast4}` : '';
}

/**
 * Черновик нового счёта по выписке: банк, номер, валюта и конечный остаток, если он есть.
 * Человек проверяет его в обычной форме счёта.
 */
export function draftFromStatement(
  parsed: ParsedStatement,
  bank: BankId,
  fallbackCurrency: CurrencyCode,
): AccountDraft {
  const { accountNumber, bankCode, cardLast4 } = parsed.account;
  const currency = parsed.closingBalance?.currency ?? parsed.rows[0]?.currency ?? fallbackCurrency;
  const closing = parsed.closingBalance;
  const isCard = !accountNumber && cardLast4 !== null;
  return {
    bankId: bank,
    name: bank === 'other' ? '' : bankName(bank),
    kind: isCard ? 'card' : 'checking',
    lastSymbols: isCard ? (cardLast4 ?? '') : '',
    accountNumber: accountNumber ?? '',
    bankCode: bankCode ?? bankCodeFor(bank),
    currency,
    ...(closing && closing.currency === currency
      ? {
          balance: formatMajorInput(money(closing.amountMinor, currency)),
          balanceAsOf: closing.date,
        }
      : { balance: '' }),
  };
}

export function guessAccount(parsed: ParsedStatement, accounts: readonly Account[]): Id | null {
  return matchAccount(parsed.account, accounts);
}

/**
 * Строки для экрана проверки по выбранному счёту: дубли и похожие на ручные помечены,
 * строки в чужой валюте получают сомнение и не выбираются по умолчанию.
 */
export function reviewForAccount(
  parsed: ParsedStatement,
  account: Account,
  transactions: readonly Transaction[],
): { rows: ReviewedRow[]; selected: Set<number> } {
  const existing = transactions.filter((t) => t.accountId === account.id);
  const rows = reviewRows(parsed.rows, existing).map((row) =>
    row.currency === account.currency
      ? row
      : {
          ...row,
          doubts: [...row.doubts, `Валюта ${row.currency}, а у счёта ${account.currency}`],
        },
  );
  const selected = defaultSelection(rows);
  rows.forEach((row, i) => {
    if (row.currency !== account.currency) selected.delete(i);
  });
  return { rows, selected };
}

/** Можно ли обновить баланс счёта из выписки: валюта та же, дата не старее подтверждённой и не в будущем. */
export function balanceUpdateFor(
  parsed: ParsedStatement,
  account: Account,
  today = todayIso(),
): StatementBalance | null {
  const b = parsed.closingBalance;
  if (!b || b.currency !== account.currency || b.date > today) return null;
  if (account.balanceAsOf !== null && b.date < account.balanceAsOf) return null;
  return b;
}

export type ImportInput = {
  accountId: Id;
  rows: readonly ReviewedRow[];
  updateBalance: StatementBalance | null;
  /**
   * Строки «похоже на внесённую вручную», которые человек не стал сохранять: это та же операция.
   * Ручной операции записывается id банка, и следующий импорт сразу считает её дублем.
   */
  sameAsManual?: readonly { transactionId: Id; externalId: string }[];
};

/** Пишет выбранные строки одной транзакцией. Категорию человек подтвердит позже («Проверь категорию»). */
export async function saveImport(db: Database, input: ImportInput): Promise<number> {
  return db.inTransaction(async (repos) => {
    const account = await repos.accounts.get(input.accountId);
    if (!account) throw new ImportError('Счёт не найден');
    for (const row of input.rows) {
      if (row.currency !== account.currency)
        throw new ImportError('Валюта строки не совпадает со счётом');
      await repos.transactions.create({
        accountId: account.id,
        amountMinor: row.amountMinor,
        currency: row.currency,
        bookedOn: row.bookedOn,
        description: row.description.slice(0, 500),
        note: '',
        categoryId: null,
        status: 'posted',
        source: 'file',
        externalId: row.externalId,
        transferGroupId: null,
        projectId: null,
        needsCategoryReview: true,
      });
    }
    for (const link of input.sameAsManual ?? []) {
      const manual = await repos.transactions.get(link.transactionId);
      if (manual && manual.accountId === account.id && manual.externalId === null) {
        await repos.transactions.update({ ...manual, externalId: link.externalId });
      }
    }
    if (input.updateBalance) {
      await repos.accounts.setBalance(
        account.id,
        input.updateBalance.amountMinor,
        input.updateBalance.date,
      );
    }
    return input.rows.length;
  });
}

export function useSaveImport() {
  const db = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportInput) => saveImport(db, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions }),
        queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
      ]);
    },
  });
}

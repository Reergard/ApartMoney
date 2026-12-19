import { bankIdForCode } from '../accounts/czechAccount';
import type { Account, BankId, Id } from '../types/account';
import type { Transaction } from '../types/transaction';
import type { AccountHint, ImportedRow, ParsedStatement } from './types';

/*
 * Что делать с разобранной выпиской: к какому счёту относится, какие строки уже есть
 * в приложении (повторная загрузка не плодит дубли), что показать на экране проверки.
 */

/** Свой счёт по подсказке из выписки: номер и код банка, IBAN, затем последние 4 цифры. */
export function matchAccount(hint: AccountHint, accounts: readonly Account[]): Id | null {
  const active = accounts.filter((a) => !a.archived);
  if (hint.accountNumber) {
    const exact = active.filter(
      (a) =>
        a.accountNumber === hint.accountNumber &&
        (hint.bankCode === null || a.bankCode === '' || a.bankCode === hint.bankCode),
    );
    if (exact.length === 1) return exact[0]?.id ?? null;
    const last4 = hint.accountNumber.replace(/\D/g, '').slice(-4);
    // По последним цифрам — только в том же банке, если код банка в выписке есть.
    const byLast = active.filter(
      (a) =>
        a.kind !== 'card' &&
        a.lastSymbols === last4 &&
        (hint.bankCode === null || a.bankCode === '' || a.bankCode === hint.bankCode),
    );
    if (byLast.length === 1) return byLast[0]?.id ?? null;
  }
  if (hint.cardLast4) {
    const cards = active.filter((a) => a.lastSymbols === hint.cardLast4);
    if (cards.length === 1) return cards[0]?.id ?? null;
  }
  return null;
}

/**
 * Чья это выписка, — проверяется сразу после разбора, до экрана проверки.
 * - `matched` — узнан свой счёт;
 * - `otherBank` — в выписке банк, которого нет среди банков человека;
 * - `otherAccount` — банк свой, но номер счёта не совпал ни с одним счётом;
 * - `unknown` — в файле нет ни банка, ни номера: счёт выбирает человек.
 */
export type StatementOwner =
  | { kind: 'matched'; accountId: Id }
  | { kind: 'otherBank'; bank: BankId }
  | { kind: 'otherAccount'; bank: BankId }
  | { kind: 'unknown' };

export function statementOwner(
  parsed: ParsedStatement,
  accounts: readonly Account[],
): StatementOwner {
  const accountId = matchAccount(parsed.account, accounts);
  if (accountId) return { kind: 'matched', accountId };
  const active = accounts.filter((a) => !a.archived);
  const code = parsed.account.bankCode;
  const bank = code ? bankIdForCode(code) : parsed.bank;
  if (bank === 'unknown') return { kind: 'unknown' };
  const known =
    bank === 'other'
      ? code !== null && active.some((a) => a.bankCode === code)
      : active.some((a) => a.bankId === bank);
  if (!known)
    return bank === 'other' && code === null ? { kind: 'unknown' } : { kind: 'otherBank', bank };
  // Свой банк: «чужой счёт» говорим, только если в выписке есть номер или карта.
  if (parsed.account.accountNumber || parsed.account.cardLast4)
    return { kind: 'otherAccount', bank };
  return { kind: 'unknown' };
}

export type RowVerdict =
  /** Новая операция — сохранится. */
  | 'new'
  /** Уже есть (тот же id банка или та же дата, сумма и описание) — пропускается. */
  | 'duplicate'
  /** Похожа на операцию, внесённую вручную, — по умолчанию не сохраняется, человек решает. */
  | 'maybeManual';

export type ReviewedRow = ImportedRow & { verdict: RowVerdict; matchedId: Id | null };

function fingerprint(t: { bookedOn: string; amountMinor: number; description: string }): string {
  const text = t.description.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
  return `${t.bookedOn}|${t.amountMinor}|${text}`;
}

/**
 * Делит строки выписки на новые и уже известные. `existing` — операции того же счёта.
 * 1. Совпал id банка — дубль.
 * 2. Без id: совпали дата, сумма и описание с операцией из файла — дубль. Одинаковые строки
 *    считаются поштучно: две одинаковые покупки кофе в выписке — две операции.
 * 3. Та же сумма и дата ±1 день у операции, внесённой вручную, — «похоже на внесённую вручную».
 */
export function reviewRows(
  rows: readonly ImportedRow[],
  existing: readonly Transaction[],
): ReviewedRow[] {
  const byExternal = new Map<string, Transaction>();
  const byPrint = new Map<string, Transaction[]>();
  for (const t of existing) {
    if (t.externalId) byExternal.set(t.externalId, t);
    if (t.source !== 'manual') {
      const key = fingerprint(t);
      byPrint.set(key, [...(byPrint.get(key) ?? []), t]);
    }
  }
  const manual = existing.filter((t) => t.source === 'manual');
  const usedManual = new Set<Id>();

  return rows.map((row) => {
    if (row.externalId) {
      const hit = byExternal.get(row.externalId);
      if (hit) return { ...row, verdict: 'duplicate', matchedId: hit.id };
    } else {
      const list = byPrint.get(fingerprint(row));
      const hit = list?.shift();
      if (hit) return { ...row, verdict: 'duplicate', matchedId: hit.id };
    }
    const similar = manual.find(
      (t) =>
        !usedManual.has(t.id) &&
        t.amountMinor === row.amountMinor &&
        t.currency === row.currency &&
        Math.abs(Date.parse(t.bookedOn) - Date.parse(row.bookedOn)) <= 86_400_000,
    );
    if (similar) {
      usedManual.add(similar.id);
      return { ...row, verdict: 'maybeManual', matchedId: similar.id };
    }
    return { ...row, verdict: 'new', matchedId: null };
  });
}

export type ImportSummary = {
  /** Сколько сохранится. */
  toSave: number;
  duplicates: number;
  maybeManual: number;
  /** Строки, которые стоит проверить (сомнения или похожая ручная). */
  doubtful: number;
  incomeMinor: number;
  expenseMinor: number;
  from: string | null;
  to: string | null;
};

/** Итог для экрана проверки. `selected` — какие строки человек оставил к сохранению. */
export function importSummary(
  rows: readonly ReviewedRow[],
  selected: ReadonlySet<number>,
): ImportSummary {
  let incomeMinor = 0;
  let expenseMinor = 0;
  let toSave = 0;
  let from: string | null = null;
  let to: string | null = null;
  rows.forEach((row, index) => {
    if (!selected.has(index)) return;
    toSave += 1;
    if (row.amountMinor > 0) incomeMinor += row.amountMinor;
    else expenseMinor -= row.amountMinor;
    if (from === null || row.bookedOn < from) from = row.bookedOn;
    if (to === null || row.bookedOn > to) to = row.bookedOn;
  });
  return {
    toSave,
    duplicates: rows.filter((r) => r.verdict === 'duplicate').length,
    maybeManual: rows.filter((r) => r.verdict === 'maybeManual').length,
    doubtful: rows.filter((r) => r.doubts.length > 0 || r.verdict === 'maybeManual').length,
    incomeMinor,
    expenseMinor,
    from,
    to,
  };
}

/** Какие строки сохранять по умолчанию: новые. Дубли и похожие на ручные — нет. */
export function defaultSelection(rows: readonly ReviewedRow[]): Set<number> {
  const set = new Set<number>();
  rows.forEach((row, index) => {
    if (row.verdict === 'new') set.add(index);
  });
  return set;
}

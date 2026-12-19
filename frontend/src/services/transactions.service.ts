import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addDays,
  cashFlow,
  convertMinor,
  currentBalance,
  findTransferCandidates,
  formatMajorInput,
  money,
  parseTransactionInput,
  todayIso,
  transferPairKey,
  validateTransactionInput,
} from '@apartmoney/core';
import type {
  Account,
  CashFlow,
  Category,
  CurrencyCode,
  Id,
  RateTable,
  Transaction,
  TransactionInput,
  TransactionInputContext,
  TransactionInputErrors,
  TransactionKind,
  TransferCandidate,
} from '@apartmoney/core';
import type { Database, Repositories } from '../db';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

/*
 * Операции: список, ручной ввод, правка, удаление, внутренние переводы.
 * Проверяет и считает core, экран хранит строки из полей, пишет этот сервис.
 * Перевод — две операции (ноги) с общим transferGroupId, правятся и удаляются вместе.
 */

export type TransactionDraft = TransactionInput;

export const TRANSACTION_KIND_TABS: readonly { id: TransactionKind; name: string }[] = [
  { id: 'expense', name: 'Расход' },
  { id: 'income', name: 'Доход' },
  { id: 'transfer', name: 'Перевод' },
];

export function emptyTransactionDraft(accountId: Id | '', today = todayIso()): TransactionDraft {
  return {
    kind: 'expense',
    accountId,
    toAccountId: '',
    amount: '',
    toAmount: '',
    bookedOn: today,
    description: '',
    categoryId: '',
    note: '',
  };
}

/** Черновик из существующей операции (одна нога или обе ноги перевода). */
export function draftFromLegs(legs: readonly Transaction[]): TransactionDraft {
  const out = legs.find((t) => t.amountMinor < 0) ?? legs[0];
  if (!out) throw new Error('пустая операция');
  const common = {
    bookedOn: out.bookedOn,
    description: out.description,
    note: out.note,
  };
  if (legs.length === 2) {
    const inc = legs.find((t) => t !== out) ?? out;
    return {
      ...common,
      kind: 'transfer',
      accountId: out.accountId,
      toAccountId: inc.accountId,
      amount: formatMajorInput(money(Math.abs(out.amountMinor), out.currency)),
      toAmount: formatMajorInput(money(Math.abs(inc.amountMinor), inc.currency)),
      categoryId: '',
    };
  }
  return {
    ...common,
    kind: out.amountMinor < 0 ? 'expense' : 'income',
    accountId: out.accountId,
    toAccountId: '',
    amount: formatMajorInput(money(Math.abs(out.amountMinor), out.currency)),
    toAmount: '',
    categoryId: out.categoryId ?? '',
  };
}

export function inputContext(
  accounts: readonly Account[],
  today = todayIso(),
): TransactionInputContext {
  const byId = new Map(accounts.map((a) => [a.id, a.currency]));
  return { today, currencyOf: (id) => byId.get(id) };
}

export function validateTransactionDraft(
  draft: TransactionDraft,
  accounts: readonly Account[],
  today = todayIso(),
): TransactionInputErrors {
  return validateTransactionInput(draft, inputContext(accounts, today));
}

export class TransactionInputError extends Error {}

/**
 * Сохраняет новую операцию или правку. `editing` — текущие ноги (одна или две).
 * Если число ног не меняется, ноги обновляются на месте: сохраняются id, источник и связи.
 * Иначе (расход стал переводом и наоборот) старые ноги удаляются и пишутся новые.
 */
export async function saveTransaction(
  db: Database,
  draft: TransactionDraft,
  editing: readonly Transaction[] | null,
  today = todayIso(),
): Promise<void> {
  await db.inTransaction(async (repos) => {
    const accounts = await repos.accounts.list({ includeArchived: true });
    const parsed = parseTransactionInput(draft, inputContext(accounts, today));
    if (!parsed.ok) throw new TransactionInputError(Object.values(parsed.errors)[0]);
    const value = parsed.value;
    const groupId =
      value.legs.length === 2
        ? (editing?.find((t) => t.transferGroupId)?.transferGroupId ?? crypto.randomUUID())
        : null;
    const fields = {
      bookedOn: value.bookedOn,
      description: value.description,
      note: value.note,
      categoryId: value.categoryId,
      transferGroupId: groupId,
      needsCategoryReview: false,
    };

    const old = editing ? sortLegs(editing) : [];
    if (old.length === value.legs.length) {
      for (const [index, leg] of value.legs.entries()) {
        const current = old[index];
        if (!current) continue;
        await repos.transactions.update({ ...current, ...leg, ...fields });
      }
      return;
    }
    for (const t of old) await repos.transactions.remove(t.id);
    for (const leg of value.legs) {
      await repos.transactions.create({
        ...leg,
        ...fields,
        status: 'posted',
        source: 'manual',
        externalId: null,
        projectId: null,
      });
    }
  });
}

/** Списание первым, зачисление вторым — в том же порядке, что ноги из core. */
function sortLegs(legs: readonly Transaction[]): Transaction[] {
  return [...legs].sort((a, b) => a.amountMinor - b.amountMinor);
}

/** Удаляет операцию; у перевода — обе ноги. */
export async function removeTransaction(db: Database, legs: readonly Transaction[]): Promise<void> {
  await db.inTransaction(async (repos) => {
    for (const t of legs) await repos.transactions.remove(t.id);
  });
}

/** Отмечает предложенную пару как перевод. Категории с обеих ног снимаются. */
export async function linkTransfer(db: Database, pair: TransferCandidate): Promise<void> {
  await db.inTransaction(async (repos: Repositories) => {
    await repos.transactions.setTransferGroup(
      [pair.outgoing.id, pair.incoming.id],
      crypto.randomUUID(),
    );
  });
}

/** Перевод снова становится двумя обычными операциями (без категории). */
export async function unlinkTransfer(db: Database, legs: readonly Transaction[]): Promise<void> {
  const [out, inc] = sortLegs(legs);
  await db.inTransaction(async (repos) => {
    await repos.transactions.setTransferGroup(
      legs.map((t) => t.id),
      null,
    );
    // Чтобы пара не вернулась в предложения сразу после «Это не перевод».
    if (out && inc) await repos.transferDismissals.add(out.id, inc.id);
  });
}

/* ---------- Список ---------- */

export type TransactionItem =
  | {
      type: 'single';
      key: string;
      date: string;
      legs: [Transaction];
      transaction: Transaction;
      account: Account | undefined;
      category: Category | undefined;
    }
  | {
      type: 'transfer';
      key: string;
      date: string;
      legs: [Transaction, Transaction];
      outgoing: Transaction;
      incoming: Transaction;
      from: Account | undefined;
      to: Account | undefined;
    };

/**
 * Строки списка, от новых к старым. Две ноги перевода — одна строка.
 * С фильтром по счёту остаются только строки, где этот счёт участвует.
 */
export function buildItems(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  categories: readonly Category[],
  accountId: Id | null = null,
): TransactionItem[] {
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const groups = new Map<string, Transaction[]>();
  const items: TransactionItem[] = [];

  for (const t of transactions) {
    if (t.transferGroupId) {
      const list = groups.get(t.transferGroupId) ?? [];
      list.push(t);
      groups.set(t.transferGroupId, list);
      continue;
    }
    items.push({
      type: 'single',
      key: t.id,
      date: t.bookedOn,
      legs: [t],
      transaction: t,
      account: accountById.get(t.accountId),
      category: t.categoryId ? categoryById.get(t.categoryId) : undefined,
    });
  }

  for (const [groupId, legs] of groups) {
    const [outgoing, incoming] = sortLegs(legs);
    if (!outgoing) continue;
    if (!incoming || legs.length !== 2) {
      // Неполный перевод (вторая нога пропала) показываем как обычную операцию.
      for (const t of legs) {
        items.push({
          type: 'single',
          key: t.id,
          date: t.bookedOn,
          legs: [t],
          transaction: t,
          account: accountById.get(t.accountId),
          category: undefined,
        });
      }
      continue;
    }
    items.push({
      type: 'transfer',
      key: groupId,
      date: outgoing.bookedOn < incoming.bookedOn ? incoming.bookedOn : outgoing.bookedOn,
      legs: [outgoing, incoming],
      outgoing,
      incoming,
      from: accountById.get(outgoing.accountId),
      to: accountById.get(incoming.accountId),
    });
  }

  return items
    .filter((item) => accountId === null || item.legs.some((t) => t.accountId === accountId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key));
}

export type DayGroup = { date: string; label: string; items: TransactionItem[] };

const DAY_FORMAT = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });
const DAY_YEAR_FORMAT = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** «Сегодня», «Вчера», «5 марта», в прошлом году — «5 марта 2025 г.». */
export function dayLabel(date: string, today = todayIso()): string {
  if (date === today) return 'Сегодня';
  if (date === addDays(today, -1)) return 'Вчера';
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12));
  return (date.slice(0, 4) === today.slice(0, 4) ? DAY_FORMAT : DAY_YEAR_FORMAT).format(value);
}

export function groupByDay(items: readonly TransactionItem[], today = todayIso()): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.date === item.date) last.items.push(item);
    else groups.push({ date: item.date, label: dayLabel(item.date, today), items: [item] });
  }
  return groups;
}

/** Пары «похоже на перевод». С фильтром — только те, где участвует счёт. */
export function transferSuggestions(
  transactions: readonly Transaction[],
  dismissed: readonly { outgoingId: Id; incomingId: Id }[],
  accountId: Id | null = null,
): TransferCandidate[] {
  const keys = new Set(dismissed.map((d) => transferPairKey(d.outgoingId, d.incomingId)));
  return findTransferCandidates(transactions, { dismissed: keys }).filter(
    (c) =>
      accountId === null ||
      c.outgoing.accountId === accountId ||
      c.incoming.accountId === accountId,
  );
}

/** Пришло и ушло за период в основной валюте; переводы не считаются. */
export function periodCashFlow(
  transactions: readonly Transaction[],
  range: { start: string; end: string },
  base: CurrencyCode,
  tables: readonly RateTable[],
  accountId: Id | null = null,
): CashFlow {
  const inRange = transactions.filter(
    (t) =>
      t.bookedOn >= range.start &&
      t.bookedOn <= range.end &&
      (accountId === null || t.accountId === accountId),
  );
  return cashFlow(inRange, base, (minor, from, on) => convertMinor(minor, from, base, tables, on));
}

/** Остаток сейчас для каждого счёта (подтверждённый + операции после него). */
export function currentBalances(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
): Map<Id, number> {
  return new Map(accounts.map((a) => [a.id, currentBalance(a, transactions)]));
}

/* ---------- Хуки ---------- */

export function useTransactions() {
  const db = useDatabase();
  return useQuery({
    queryKey: queryKeys.transactionList,
    queryFn: () => db.transactions.list(),
  });
}

export function useTransferDismissals() {
  const db = useDatabase();
  return useQuery({
    queryKey: queryKeys.transferDismissals,
    queryFn: () => db.transferDismissals.list(),
  });
}

/** После записи операций сбрасываются операции, счета (привязки, остаток сейчас) и категории. */
function useTransactionMutation<T>(fn: (db: Database, input: T) => Promise<unknown>) {
  const db = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => fn(db, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.transactions }),
        queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
        queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
      ]);
    },
  });
}

export const useSaveTransaction = () =>
  useTransactionMutation(
    (db, input: { draft: TransactionDraft; editing: readonly Transaction[] | null }) =>
      saveTransaction(db, input.draft, input.editing),
  );

export const useRemoveTransaction = () =>
  useTransactionMutation((db, legs: readonly Transaction[]) => removeTransaction(db, legs));

export const useLinkTransfer = () =>
  useTransactionMutation((db, pair: TransferCandidate) => linkTransfer(db, pair));

export const useUnlinkTransfer = () =>
  useTransactionMutation((db, legs: readonly Transaction[]) => unlinkTransfer(db, legs));

export const useDismissTransfer = () =>
  useTransactionMutation((db, pair: TransferCandidate) =>
    db.transferDismissals.add(pair.outgoing.id, pair.incoming.id),
  );

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  balanceFreshness,
  bankCodeFor,
  formatAccountNumber,
  normalizeAccountInput,
  parseBalanceInput,
  parseRequiredAmount,
  todayIso,
  validateAccountInput,
} from '@apartmoney/core';
import type {
  Account,
  AccountInputErrors,
  AccountKind,
  BalanceFreshness,
  BalanceFreshnessLevel,
  BankId,
  CurrencyCode,
  Id,
} from '@apartmoney/core';
import type { AccountUsage, Database } from '../db';
import { pluralRu } from '../shared/plural';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

/*
 * Счета: список, правка, ручной остаток, архив и удаление.
 * Экран хранит строки из полей как есть, проверяет и считает core, пишет — этот сервис.
 */

/** Вкладки формы: счёт с номером или карта с последними 4 цифрами. */
export type AccountTab = 'account' | 'card';

export function accountTabOf(kind: AccountKind): AccountTab {
  return kind === 'card' ? 'card' : 'account';
}

/** Вид счёта внутри вкладки «Счёт». */
export const BANK_ACCOUNT_KINDS: readonly { id: AccountKind; name: string }[] = [
  { id: 'checking', name: 'Текущий' },
  { id: 'savings', name: 'Сберегательный' },
];

const KIND_NAMES: Record<AccountKind, string> = {
  checking: 'Текущий счёт',
  savings: 'Сберегательный счёт',
  card: 'Карта',
  cash: 'Наличные',
  investment: 'Инвестиции',
  loan: 'Кредит',
};

export function accountKindName(kind: AccountKind): string {
  return KIND_NAMES[kind];
}

/** Как показать счёт рядом с названием: «··0042» у карты, «19-1234567805/0800» у счёта. */
export function accountIdentity(account: {
  kind: AccountKind;
  lastSymbols: string;
  accountNumber: string;
  bankCode: string;
}): string {
  if (account.kind === 'card') return account.lastSymbols ? `··${account.lastSymbols}` : '';
  if (account.accountNumber) return formatAccountNumber(account.accountNumber, account.bankCode);
  return account.lastSymbols ? `··${account.lastSymbols}` : '';
}

/** Черновик формы счёта: строки из полей. */
export type AccountDraft = {
  /** Банк карты. У счёта банк определяется по коду банка. */
  bankId: BankId;
  name: string;
  kind: AccountKind;
  /** Карта: последние 4 цифры. */
  lastSymbols: string;
  /** Счёт: номер и код банка. */
  accountNumber: string;
  bankCode: string;
  currency: CurrencyCode;
  /** Остаток сейчас. Обязателен только для нового счёта, у существующего меняется через «Обновить баланс». */
  balance: string;
  /** Дата остатка нового счёта, если он взят из выписки. Без неё — сегодня. */
  balanceAsOf?: string;
};

export function emptyAccountDraft(currency: CurrencyCode): AccountDraft {
  return {
    bankId: 'ceska_sporitelna',
    name: '',
    kind: 'checking',
    lastSymbols: '',
    accountNumber: '',
    bankCode: bankCodeFor('ceska_sporitelna'),
    currency,
    balance: '',
  };
}

export function draftFromAccount(account: Account): AccountDraft {
  const { bankId, name, kind, lastSymbols, accountNumber, bankCode, currency } = account;
  return {
    bankId,
    name,
    kind,
    // У счёта последние цифры берутся из номера, в форме их нет.
    lastSymbols: kind === 'card' ? lastSymbols : '',
    accountNumber,
    bankCode: bankCode || (kind === 'card' ? '' : bankCodeFor(bankId)),
    currency,
    balance: '',
  };
}

/** Ошибки по полям. `isNew` — новый счёт, тогда остаток обязателен. */
export function validateAccountDraft(draft: AccountDraft, isNew: boolean): AccountInputErrors {
  const errors = validateAccountInput(draft);
  if (isNew) {
    const balance = parseNewBalance(draft);
    if (!balance.ok) errors.balance = balance.error;
  }
  return errors;
}

function parseNewBalance(draft: AccountDraft) {
  return parseRequiredAmount(draft.balance, draft.currency, {
    allowNegative: true,
    allowZero: true,
    emptyMessage: 'Сколько сейчас на счёте?',
  });
}

export class AccountInputError extends Error {}

function assertValid(draft: AccountDraft, isNew: boolean) {
  const errors = validateAccountDraft(draft, isNew);
  const first = Object.values(errors)[0];
  if (first) throw new AccountInputError(first);
}

export function isUnused(usage: AccountUsage): boolean {
  return usage.transactions + usage.recurringPayments + usage.paymentInstances === 0;
}

/** Новый счёт сразу с остатком, подтверждённым сегодняшним днём. */
export async function createAccount(
  db: Database,
  draft: AccountDraft,
  today = todayIso(),
): Promise<Account> {
  assertValid(draft, true);
  const balance = parseNewBalance(draft);
  if (!balance.ok) throw new AccountInputError(balance.error);
  return db.accounts.create({
    ...normalizeAccountInput(draft, draft.bankId),
    name: draft.name.trim(),
    currency: draft.currency,
    kind: draft.kind,
    balanceMinor: balance.minor,
    balanceAsOf: draft.balanceAsOf && draft.balanceAsOf <= today ? draft.balanceAsOf : today,
    note: '',
    isBusiness: false,
    isShared: false,
    includeInNetWorth: true,
    archived: false,
  });
}

/**
 * Правка счёта. Валюту можно сменить, только пока к счёту ничего не привязано:
 * иначе суммы операций и платежей потеряли бы смысл.
 */
export async function updateAccount(db: Database, id: Id, draft: AccountDraft): Promise<void> {
  assertValid(draft, false);
  await db.inTransaction(async (repos) => {
    const current = await repos.accounts.get(id);
    if (!current) throw new AccountInputError('Счёт не найден');
    if (current.currency !== draft.currency && !isUnused(await repos.accounts.usage(id))) {
      throw new AccountInputError('У счёта уже есть операции или платежи, валюту не сменить');
    }
    await repos.accounts.update({
      ...current,
      ...normalizeAccountInput(draft, draft.bankId),
      name: draft.name.trim(),
      kind: draft.kind,
      currency: draft.currency,
    });
  });
}

export type BalanceDraft = { amount: string; asOf: string };

/** Ручной остаток. Сумму и дату разбирает core, без float. */
export async function saveBalance(
  db: Database,
  account: Account,
  draft: BalanceDraft,
  today = todayIso(),
): Promise<void> {
  const parsed = parseBalanceInput(draft, account.currency, today);
  if (!parsed.ok) throw new AccountInputError(Object.values(parsed.errors)[0]);
  await db.accounts.setBalance(account.id, parsed.balanceMinor, parsed.asOf);
}

/** Удаляет только пустой счёт. Счёт с историей — в архив, чтобы её не потерять. */
export async function removeAccount(db: Database, id: Id): Promise<void> {
  await db.inTransaction(async (repos) => {
    if (!isUnused(await repos.accounts.usage(id))) {
      throw new AccountInputError(
        'У счёта есть операции или платежи — его можно только архивировать',
      );
    }
    await repos.accounts.remove(id);
  });
}

/* ---------- Свежесть остатка: считает core, здесь только слова ---------- */

export type FreshnessView = BalanceFreshness & {
  /** «Обновлён сегодня», «обновлён 3 дня назад», «Баланс не вводили». */
  text: string;
  /** Короткая метка для заметных уровней, иначе null. */
  label: string | null;
};

const LABELS: Record<BalanceFreshnessLevel, string | null> = {
  fresh: null,
  maybe: 'Возможно не актуален',
  aging: 'Стареет',
  stale: 'Устарел',
  never: null,
};

export function freshnessView(account: Account, today = todayIso()): FreshnessView {
  const freshness = balanceFreshness(account.balanceAsOf, today);
  return { ...freshness, text: freshnessText(freshness.daysAgo), label: LABELS[freshness.level] };
}

function freshnessText(daysAgo: number | null): string {
  if (daysAgo === null) return 'Баланс не вводили';
  if (daysAgo === 0) return 'Обновлён сегодня';
  if (daysAgo === 1) return 'Обновлён вчера';
  return `Обновлён ${daysAgo} ${pluralRu(daysAgo, 'день', 'дня', 'дней')} назад`;
}

/* ---------- Хуки для экранов ---------- */

export function useAccounts(options: { includeArchived?: boolean } = {}) {
  const db = useDatabase();
  const includeArchived = options.includeArchived ?? false;
  return useQuery({
    queryKey: queryKeys.accountList(includeArchived),
    queryFn: () => db.accounts.list({ includeArchived }),
  });
}

export function useAccountUsage(id: Id | null) {
  const db = useDatabase();
  return useQuery({
    queryKey: queryKeys.accountUsage(id ?? ''),
    queryFn: () => db.accounts.usage(id ?? ''),
    enabled: id !== null,
  });
}

/** Мутация над счетами: после неё сбрасываются все запросы счетов (и настройки — счёт зарплаты). */
function useAccountMutation<T, R = unknown>(fn: (db: Database, input: T) => Promise<R>) {
  const db = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => fn(db, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
      ]);
    },
  });
}

export const useCreateAccount = () =>
  useAccountMutation((db, draft: AccountDraft) => createAccount(db, draft));

export const useUpdateAccount = () =>
  useAccountMutation((db, input: { id: Id; draft: AccountDraft }) =>
    updateAccount(db, input.id, input.draft),
  );

export const useSaveBalance = () =>
  useAccountMutation((db, input: { account: Account; draft: BalanceDraft }) =>
    saveBalance(db, input.account, input.draft),
  );

export const useSetArchived = () =>
  useAccountMutation((db, input: { id: Id; archived: boolean }) =>
    db.accounts.setArchived(input.id, input.archived),
  );

export const useRemoveAccount = () => useAccountMutation((db, id: Id) => removeAccount(db, id));

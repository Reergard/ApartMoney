import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  bankCodeFor,
  bankIdForCode,
  hasAccountNumber,
  normalizeAccountInput,
  parseRequiredAmount,
  todayIso,
  validateAccountInput,
} from '@apartmoney/core';
import type { AccountKind, AppSettings, BankId, CurrencyCode } from '@apartmoney/core';
import type { Database } from '../db';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

/*
 * Первый запуск: валюта → банки → счета с остатком → зарплата.
 * Валюта идёт первой: от неё зависит, как читать суммы остатка и зарплаты.
 * Экран хранит черновик как есть (строки из полей), проверка и запись — здесь.
 */

/** Порядок — по числу клиентов. `note` — подсказка для бывших названий. */
export const BANK_OPTIONS: readonly { id: BankId; name: string; note?: string }[] = [
  { id: 'ceska_sporitelna', name: 'Česká spořitelna' },
  { id: 'csob', name: 'ČSOB' },
  { id: 'komercni', name: 'Komerční banka' },
  { id: 'raiffeisen', name: 'Raiffeisenbank', note: 'и бывшие клиенты Citibank' },
  { id: 'moneta', name: 'MONETA Money Bank', note: 'бывший GE Money Bank' },
  { id: 'unicredit', name: 'UniCredit Bank' },
  { id: 'fio', name: 'Fio banka' },
  { id: 'air', name: 'Air Bank' },
  { id: 'mbank', name: 'mBank' },
  { id: 'other', name: 'Другой банк' },
];

export type DraftAccount = {
  /** Ключ строки на экране, до записи в базу id ещё нет. */
  key: string;
  /** Банк группы на экране. Код банка у счёта должен ему соответствовать. */
  bankId: BankId;
  name: string;
  kind: AccountKind;
  /** Карта: последние 4 цифры. */
  lastSymbols: string;
  /** Счёт: номер и код банка (подставляется по банку группы). */
  accountNumber: string;
  bankCode: string;
  /** Сколько на счёте сейчас — строка из поля. Обязательна: без неё не посчитать «хватит ли». */
  balance: string;
};

export type OnboardingDraft = {
  banks: BankId[];
  accounts: DraftAccount[];
  hasSalary: boolean;
  payday: string;
  salary: string;
  salaryAccountKey: string | null;
  currency: CurrencyCode;
};

export const emptyDraft: OnboardingDraft = {
  banks: [],
  accounts: [],
  hasSalary: true,
  payday: '',
  salary: '',
  salaryAccountKey: null,
  currency: 'CZK',
};

export function bankName(bankId: BankId): string {
  return BANK_OPTIONS.find((bank) => bank.id === bankId)?.name ?? bankId;
}

export function newDraftAccount(bankId: BankId): DraftAccount {
  return {
    key: crypto.randomUUID(),
    bankId,
    name: 'Běžný účet',
    kind: 'checking',
    lastSymbols: '',
    accountNumber: '',
    bankCode: bankCodeFor(bankId),
    balance: '',
  };
}

/** Счета черновика после смены банков: у нового банка появляется один счёт, у убранного — исчезают. */
export function syncAccountsWithBanks(draft: OnboardingDraft): DraftAccount[] {
  const kept = draft.accounts.filter((account) => draft.banks.includes(account.bankId));
  const missing = draft.banks.filter((bank) => !kept.some((account) => account.bankId === bank));
  return [...kept, ...missing.map(newDraftAccount)];
}

/** Ошибки по полям. Пустой объект — шаг можно пройти. */
export type StepErrors = Record<string, string>;

export function validateBanks(draft: OnboardingDraft): StepErrors {
  return draft.banks.length === 0 ? { banks: 'Выбери хотя бы один банк' } : {};
}

export function validateAccounts(draft: OnboardingDraft): StepErrors {
  const errors: StepErrors = {};
  if (draft.accounts.length === 0) errors.accounts = 'Добавь хотя бы один счёт';
  for (const account of draft.accounts) {
    const fieldErrors = validateAccountInput(account);
    if (fieldErrors.name) errors[`${account.key}.name`] = fieldErrors.name;
    for (const field of ['lastSymbols', 'accountNumber', 'bankCode'] as const) {
      const message = fieldErrors[field];
      if (message) errors[`${account.key}.${field}`] = message;
    }
    const mismatch = bankCodeMismatch(account);
    if (!fieldErrors.bankCode && mismatch) errors[`${account.key}.bankCode`] = mismatch;
    const balance = parseBalance(account.balance, draft.currency);
    if (!balance.ok) errors[`${account.key}.balance`] = balance.error;
  }
  return errors;
}

/** Счёт лежит в группе банка, а код банка ведёт в другой банк. */
function bankCodeMismatch(account: DraftAccount): string | null {
  if (!hasAccountNumber(account.kind)) return null;
  const codeBank = bankIdForCode(account.bankCode);
  if (codeBank === account.bankId) return null;
  return codeBank === 'other'
    ? `Код ${account.bankCode.trim()} — не ${bankName(account.bankId)}`
    : `Код ${account.bankCode.trim()} — это ${bankName(codeBank)}`;
}

export function parsePayday(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const day = Number(text);
  return day >= 1 && day <= 31 ? day : null;
}

/** Остаток счёта: обязателен, может быть 0 или в минусе. */
export function parseBalance(raw: string, currency: CurrencyCode) {
  return parseRequiredAmount(raw, currency, {
    allowNegative: true,
    allowZero: true,
    emptyMessage: 'Сколько сейчас на счёте?',
  });
}

/** Сумма зарплаты: обязательна и больше нуля, без неё не посчитать период. */
export function parseSalary(raw: string, currency: CurrencyCode) {
  return parseRequiredAmount(raw, currency, {
    allowNegative: false,
    allowZero: false,
    emptyMessage: 'Сколько приходит?',
  });
}

export function validateSalary(draft: OnboardingDraft): StepErrors {
  if (!draft.hasSalary) return {};
  const errors: StepErrors = {};
  if (parsePayday(draft.payday) === null) errors.payday = 'Число от 1 до 31';
  const salary = parseSalary(draft.salary, draft.currency);
  if (!salary.ok) errors.salary = salary.error;
  if (!draft.accounts.some((account) => account.key === draft.salaryAccountKey)) {
    errors.salaryAccountKey = 'На какой счёт приходит зарплата?';
  }
  return errors;
}

/** Записывает счета и настройки одной транзакцией. Возвращает сохранённые настройки. */
export async function finishOnboarding(
  db: Database,
  draft: OnboardingDraft,
  today = todayIso(),
): Promise<AppSettings> {
  const errors = { ...validateBanks(draft), ...validateAccounts(draft), ...validateSalary(draft) };
  if (Object.keys(errors).length > 0) throw new Error(Object.values(errors)[0]);

  return db.inTransaction(async (repos) => {
    const idByKey = new Map<string, string>();
    for (const account of draft.accounts) {
      const created = await repos.accounts.create({
        ...normalizeAccountInput(account, account.bankId),
        name: account.name.trim(),
        currency: draft.currency,
        kind: account.kind,
        balanceMinor: requireOk(parseBalance(account.balance, draft.currency)),
        balanceAsOf: today,
        note: '',
        isBusiness: false,
        isShared: false,
        includeInNetWorth: true,
        archived: false,
      });
      idByKey.set(account.key, created.id);
    }

    const salary = draft.hasSalary ? requireOk(parseSalary(draft.salary, draft.currency)) : null;
    const settings: AppSettings = {
      baseCurrency: draft.currency,
      payday: draft.hasSalary ? parsePayday(draft.payday) : null,
      delayBufferDays: 0,
      salaryMinor: salary,
      salaryAccountId:
        draft.hasSalary && draft.salaryAccountKey
          ? (idByKey.get(draft.salaryAccountKey) ?? null)
          : null,
      onboardedOn: today,
    };
    await repos.settings.save(settings);
    return settings;
  });
}

/** Суммы уже проверены валидаторами шагов, сюда ошибка дойти не должна. */
function requireOk(result: { ok: true; minor: number } | { ok: false; error: string }): number {
  if (!result.ok) throw new Error(result.error);
  return result.minor;
}

export function useFinishOnboarding() {
  const db = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (draft: OnboardingDraft) => finishOnboarding(db, draft),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.settings }),
        queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
      ]);
    },
  });
}

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MoneyError, parseMajorToMinor, todayIso } from '@apartmoney/core';
import type { AccountKind, AppSettings, BankId, CurrencyCode } from '@apartmoney/core';
import type { Database } from '../db';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

/*
 * Первый запуск: банки → счета → зарплата → валюта.
 * Экран хранит черновик как есть (строки из полей), проверка и запись — здесь.
 */

export const BANK_OPTIONS: readonly { id: BankId; name: string }[] = [
  { id: 'ceska_sporitelna', name: 'Česká spořitelna' },
  { id: 'raiffeisen', name: 'Raiffeisenbank' },
  { id: 'other', name: 'Другой банк' },
];

export const ONBOARDING_ACCOUNT_KINDS: readonly { id: AccountKind; name: string }[] = [
  { id: 'checking', name: 'Текущий счёт' },
  { id: 'card', name: 'Карта' },
  { id: 'savings', name: 'Сберегательный' },
];

export type DraftAccount = {
  /** Ключ строки на экране, до записи в базу id ещё нет. */
  key: string;
  bankId: BankId;
  name: string;
  lastSymbols: string;
  kind: AccountKind;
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
    lastSymbols: '',
    kind: 'checking',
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

const LAST_SYMBOLS = /^[0-9A-Za-z]{0,6}$/;

export function validateAccounts(draft: OnboardingDraft): StepErrors {
  const errors: StepErrors = {};
  if (draft.accounts.length === 0) errors.accounts = 'Добавь хотя бы один счёт';
  for (const account of draft.accounts) {
    if (account.name.trim() === '') errors[`${account.key}.name`] = 'Как называется счёт?';
    if (!LAST_SYMBOLS.test(account.lastSymbols.trim())) {
      errors[`${account.key}.lastSymbols`] = 'До 6 цифр или букв, полный номер не нужен';
    }
  }
  return errors;
}

export function parsePayday(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const day = Number(text);
  return day >= 1 && day <= 31 ? day : null;
}

/** Сумма зарплаты в минимальных единицах или null, если строка не сумма. Пустая строка — не ошибка. */
export function parseSalary(raw: string, currency: CurrencyCode): number | null | 'invalid' {
  if (raw.trim() === '') return null;
  try {
    const minor = parseMajorToMinor(raw, currency);
    return minor > 0 ? minor : 'invalid';
  } catch (error) {
    if (error instanceof MoneyError) return 'invalid';
    throw error;
  }
}

export function validateSalary(draft: OnboardingDraft): StepErrors {
  if (!draft.hasSalary) return {};
  const errors: StepErrors = {};
  if (parsePayday(draft.payday) === null) errors.payday = 'Число от 1 до 31';
  if (parseSalary(draft.salary, draft.currency) === 'invalid') errors.salary = 'Не похоже на сумму';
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
        bankId: account.bankId,
        name: account.name.trim(),
        lastSymbols: account.lastSymbols.trim(),
        currency: draft.currency,
        kind: account.kind,
        balanceMinor: 0,
        balanceAsOf: null,
        note: '',
        isBusiness: false,
        isShared: false,
        includeInNetWorth: true,
        archived: false,
      });
      idByKey.set(account.key, created.id);
    }

    const salary = draft.hasSalary ? parseSalary(draft.salary, draft.currency) : null;
    const settings: AppSettings = {
      baseCurrency: draft.currency,
      payday: draft.hasSalary ? parsePayday(draft.payday) : null,
      delayBufferDays: 0,
      salaryMinor: typeof salary === 'number' ? salary : null,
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

import { useState } from 'react';
import type { FormEvent } from 'react';
import { needsToAmount, todayIso } from '@apartmoney/core';
import type { Account, Category, TransactionInputField, TransactionKind } from '@apartmoney/core';
import {
  inputContext,
  TRANSACTION_KIND_TABS,
  validateTransactionDraft,
} from '../services/transactions.service';
import type { TransactionDraft } from '../services/transactions.service';
import { Button } from '../shared/Button';
import { Field } from '../shared/Field';
import { SelectField } from '../shared/SelectField';
import { Tabs } from '../shared/Tabs';
import styles from './Transactions.module.css';

type Props = {
  initial: TransactionDraft;
  accounts: readonly Account[];
  categories: readonly Category[];
  submitLabel: string;
  pending: boolean;
  error?: string;
  onSubmit: (draft: TransactionDraft) => void;
  onCancel: () => void;
};

/**
 * Форма операции: вкладки «Расход / Доход / Перевод», счёт, сумма, дата, категория, описание, заметка.
 * Ошибка поля видна сразу, как только поле тронули (ушли из него), и у всех полей — после «Сохранить».
 */
export function TransactionForm({
  initial,
  accounts,
  categories,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const [draft, setDraft] = useState(initial);
  const [touched, setTouched] = useState<ReadonlySet<TransactionInputField>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const today = todayIso();
  const allErrors = validateTransactionDraft(draft, accounts, today);
  const errorOf = (field: TransactionInputField) =>
    submitted || touched.has(field) ? allErrors[field] : undefined;
  const touch = (field: TransactionInputField) =>
    setTouched((set) => (set.has(field) ? set : new Set(set).add(field)));
  const change = (patch: Partial<TransactionDraft>, field?: TransactionInputField) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (field) touch(field);
  };

  const currencyOf = (id: string) => accounts.find((a) => a.id === id)?.currency;
  const fromCurrency = draft.accountId ? currencyOf(draft.accountId) : undefined;
  const toCurrency = draft.toAccountId ? currencyOf(draft.toAccountId) : undefined;
  const showToAmount = needsToAmount(draft, inputContext(accounts, today));
  const isTransfer = draft.kind === 'transfer';

  const accountOptions = accounts.map((a) => ({
    value: a.id,
    label: `${a.name} · ${a.currency}`,
  }));
  const kindCategories = categories
    .filter((c) => c.kind === (draft.kind === 'income' ? 'income' : 'expense'))
    .map((c) => ({ value: c.id, label: c.name }));

  const switchKind = (kind: TransactionKind) => {
    setDraft((d) => {
      const stillValid = categories.some(
        (c) => c.id === d.categoryId && c.kind === (kind === 'income' ? 'income' : 'expense'),
      );
      return { ...d, kind, categoryId: stillValid ? d.categoryId : '' };
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validateTransactionDraft(draft, accounts, todayIso())).length === 0) {
      onSubmit(draft);
    }
  };

  return (
    <form className={styles.stack} onSubmit={submit} noValidate>
      <Tabs
        label="Вид операции"
        name="transaction-kind"
        options={TRANSACTION_KIND_TABS}
        value={draft.kind}
        onChange={switchKind}
      />

      <SelectField
        label={isTransfer ? 'Откуда' : 'Счёт'}
        value={draft.accountId}
        placeholder="Выбери счёт"
        options={accountOptions}
        onChange={(e) => change({ accountId: e.target.value }, 'accountId')}
        onBlur={() => touch('accountId')}
        error={errorOf('accountId')}
      />

      {isTransfer ? (
        <SelectField
          label="Куда"
          value={draft.toAccountId}
          placeholder="Выбери счёт"
          options={accountOptions.filter((o) => o.value !== draft.accountId)}
          onChange={(e) => change({ toAccountId: e.target.value }, 'toAccountId')}
          onBlur={() => touch('toAccountId')}
          error={errorOf('toAccountId')}
        />
      ) : null}

      <div className={styles.row2}>
        <Field
          className={styles.grow}
          label={fromCurrency ? `Сумма, ${fromCurrency}` : 'Сумма'}
          value={draft.amount}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          onChange={(e) => change({ amount: e.target.value })}
          onBlur={() => touch('amount')}
          error={errorOf('amount')}
        />
        <Field
          className={styles.date}
          label="Дата"
          type="date"
          value={draft.bookedOn}
          max={today}
          onChange={(e) => change({ bookedOn: e.target.value }, 'bookedOn')}
          onBlur={() => touch('bookedOn')}
          error={errorOf('bookedOn')}
        />
      </div>

      {showToAmount ? (
        <Field
          label={`Пришло на второй счёт, ${toCurrency ?? ''}`}
          hint="Счета в разных валютах: укажи сумму, которая пришла"
          value={draft.toAmount}
          inputMode="decimal"
          autoComplete="off"
          onChange={(e) => change({ toAmount: e.target.value })}
          onBlur={() => touch('toAmount')}
          error={errorOf('toAmount')}
        />
      ) : null}

      {isTransfer ? (
        <p className={styles.muted}>
          Перевод между своими счетами не считается ни доходом, ни расходом.
        </p>
      ) : (
        <SelectField
          label="Категория"
          value={draft.categoryId}
          placeholder="Выбери категорию"
          options={kindCategories}
          onChange={(e) => change({ categoryId: e.target.value }, 'categoryId')}
          onBlur={() => touch('categoryId')}
          error={errorOf('categoryId')}
        />
      )}

      <Field
        label="Описание"
        value={draft.description}
        placeholder={isTransfer ? 'Например, на сбережения' : 'Где или за что'}
        onChange={(e) => change({ description: e.target.value })}
        onBlur={() => touch('description')}
        error={errorOf('description')}
      />

      <Field
        label="Заметка"
        value={draft.note}
        placeholder="Необязательно"
        onChange={(e) => change({ note: e.target.value })}
        onBlur={() => touch('note')}
        error={errorOf('note')}
      />

      {error ? <p className={styles.error}>{error}</p> : null}

      <div className={styles.actions}>
        <Button type="submit" block disabled={pending}>
          {submitLabel}
        </Button>
        <Button variant="ghost" block onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  );
}

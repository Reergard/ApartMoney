import { useState } from 'react';
import type { FormEvent } from 'react';
import { formatMajorInput, money, parseBalanceInput, todayIso } from '@apartmoney/core';
import type { Account } from '@apartmoney/core';
import type { BalanceDraft } from '../services/accounts.service';
import { Button } from '../shared/Button';
import { Field } from '../shared/Field';
import styles from './Accounts.module.css';

type Props = {
  account: Account;
  pending: boolean;
  error?: string;
  onSubmit: (draft: BalanceDraft) => void;
  onCancel: () => void;
};

/** Ручной ввод остатка: сумма (можно минус) и дата, на которую она верна. */
export function BalanceForm({ account, pending, error, onSubmit, onCancel }: Props) {
  const today = todayIso();
  const [draft, setDraft] = useState<BalanceDraft>(() => ({
    amount:
      account.balanceAsOf === null
        ? ''
        : formatMajorInput(money(account.balanceMinor, account.currency)),
    asOf: today,
  }));
  const [touched, setTouched] = useState(false);
  const parsed = parseBalanceInput(draft, account.currency, today);
  const errors = touched && !parsed.ok ? parsed.errors : {};

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (parsed.ok) onSubmit(draft);
  };

  return (
    <form className={styles.stack} onSubmit={submit} noValidate>
      <Field
        label={`Сколько на счёте сейчас, ${account.currency}`}
        value={draft.amount}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        hint="Как в приложении банка."
        onChange={(e) => setDraft((d) => ({ ...d, amount: e.target.value }))}
        error={errors.amount}
      />
      {/* На цифровой клавиатуре телефона минуса часто нет. */}
      <Button
        variant="ghost"
        onClick={() => setDraft((d) => ({ ...d, amount: toggleMinus(d.amount) }))}
      >
        {draft.amount.trim().startsWith('-') ? 'Убрать минус' : 'Баланс в минусе'}
      </Button>
      <Field
        label="На какую дату"
        type="date"
        value={draft.asOf}
        max={today}
        onChange={(e) => setDraft((d) => ({ ...d, asOf: e.target.value }))}
        error={errors.asOf}
      />
      {error ? <p className={styles.error}>{error}</p> : null}
      <div className={styles.actions}>
        <Button type="submit" block disabled={pending}>
          Сохранить баланс
        </Button>
        <Button variant="ghost" block onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  );
}

/** Ставит или убирает минус перед строкой. Это правка текста поля, не расчёт. */
function toggleMinus(text: string): string {
  const trimmed = text.trim();
  return trimmed.startsWith('-') || trimmed.startsWith('−') ? trimmed.slice(1) : `-${trimmed}`;
}

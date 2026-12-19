import { useState } from 'react';
import type { FormEvent } from 'react';
import { bankCodeFor, CURRENCY_CODES, currencySymbol } from '@apartmoney/core';
import type { BankId, CurrencyCode } from '@apartmoney/core';
import { validateAccountDraft } from '../services/accounts.service';
import type { AccountDraft } from '../services/accounts.service';
import { BANK_OPTIONS } from '../services/onboarding.service';
import { Button } from '../shared/Button';
import { Field } from '../shared/Field';
import { SelectField } from '../shared/SelectField';
import { AccountIdentityFields, AccountTabs } from './AccountIdentity';
import styles from './Accounts.module.css';

type Props = {
  initial: AccountDraft;
  submitLabel: string;
  /** Новый счёт: показывается обязательное поле остатка. */
  isNew?: boolean;
  /** Валюту нельзя менять, когда к счёту уже привязаны операции или платежи. */
  currencyLocked?: boolean;
  pending: boolean;
  /** Ошибка записи (например, из сервиса). */
  error?: string;
  onSubmit: (draft: AccountDraft) => void;
  onCancel?: () => void;
};

/** Форма счёта или карты: вкладки, название, номер (или 4 цифры карты), валюта, остаток. */
export function AccountForm({
  initial,
  submitLabel,
  isNew = false,
  currencyLocked = false,
  pending,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const [draft, setDraft] = useState(initial);
  const [touched, setTouched] = useState(false);
  const errors = touched ? validateAccountDraft(draft, isNew) : {};
  const change = (patch: Partial<AccountDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(validateAccountDraft(draft, isNew)).length === 0) onSubmit(draft);
  };

  return (
    <form className={styles.stack} onSubmit={submit} noValidate>
      <AccountTabs
        kind={draft.kind}
        name="account-tab"
        onChange={(kind) => change({ kind, bankCode: draft.bankCode || bankCodeFor(draft.bankId) })}
      />

      <Field
        label="Название"
        value={draft.name}
        placeholder={draft.kind === 'card' ? 'Debetní karta' : 'Běžný účet'}
        onChange={(e) => change({ name: e.target.value })}
        error={errors.name}
      />

      <AccountIdentityFields values={draft} name="account" errors={errors} onChange={change} />

      {draft.kind === 'card' ? (
        <SelectField
          label="Банк"
          options={BANK_OPTIONS.map((bank) => ({ value: bank.id, label: bank.name }))}
          value={draft.bankId}
          onChange={(e) => change({ bankId: e.target.value as BankId })}
        />
      ) : null}

      <label className={styles.fieldset}>
        <span className={styles.legend}>Валюта</span>
        <select
          className={styles.select}
          value={draft.currency}
          disabled={currencyLocked}
          onChange={(e) => change({ currency: e.target.value as CurrencyCode })}
        >
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {code} · {currencySymbol(code)}
            </option>
          ))}
        </select>
        {currencyLocked ? (
          <span className={styles.muted}>У счёта есть операции или платежи, валюта закреплена</span>
        ) : null}
      </label>

      {isNew ? (
        <Field
          label={`Сколько на счёте сейчас, ${draft.currency}`}
          value={draft.balance}
          inputMode="decimal"
          autoComplete="off"
          placeholder="как в приложении банка"
          onChange={(e) => change({ balance: e.target.value })}
          error={errors.balance}
        />
      ) : null}

      {error ? <p className={styles.error}>{error}</p> : null}

      <div className={styles.actions}>
        <Button type="submit" block disabled={pending}>
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="ghost" block onClick={onCancel}>
            Отмена
          </Button>
        ) : null}
      </div>
    </form>
  );
}

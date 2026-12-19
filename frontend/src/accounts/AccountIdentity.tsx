import { bankIdForCode } from '@apartmoney/core';
import type { AccountKind } from '@apartmoney/core';
import { accountTabOf, BANK_ACCOUNT_KINDS } from '../services/accounts.service';
import type { AccountTab } from '../services/accounts.service';
import { bankName } from '../services/onboarding.service';
import { Field } from '../shared/Field';
import styles from './Accounts.module.css';

type TabsProps = {
  kind: AccountKind;
  name: string;
  onChange: (kind: AccountKind) => void;
};

const TABS: readonly { id: AccountTab; label: string; kind: AccountKind }[] = [
  { id: 'account', label: 'Счёт', kind: 'checking' },
  { id: 'card', label: 'Карта', kind: 'card' },
];

/** Вкладки над формой: счёт (номер и код банка) или карта (последние 4 цифры). */
export function AccountTabs({ kind, name, onChange }: TabsProps) {
  const active = accountTabOf(kind);
  return (
    <div className={styles.tabs} role="radiogroup" aria-label="Счёт или карта">
      {TABS.map((tab) => (
        <label
          key={tab.id}
          className={active === tab.id ? `${styles.tab} ${styles.tabActive}` : styles.tab}
        >
          <input
            type="radio"
            className={styles.hidden}
            name={name}
            checked={active === tab.id}
            onChange={() => onChange(tab.kind)}
          />
          {tab.label}
        </label>
      ))}
    </div>
  );
}

export type IdentityValues = {
  kind: AccountKind;
  lastSymbols: string;
  accountNumber: string;
  bankCode: string;
};

type FieldsProps = {
  values: IdentityValues;
  /** Уникальное имя для радиокнопок вида счёта. */
  name: string;
  errors: Partial<Record<'lastSymbols' | 'accountNumber' | 'bankCode', string>>;
  onChange: (patch: Partial<IdentityValues>) => void;
};

/** Поля под вкладками: у счёта номер, код банка и вид, у карты последние 4 цифры. */
export function AccountIdentityFields({ values, name, errors, onChange }: FieldsProps) {
  if (accountTabOf(values.kind) === 'card') {
    return (
      <Field
        label="Последние 4 цифры карты"
        value={values.lastSymbols}
        inputMode="numeric"
        maxLength={4}
        placeholder="1234"
        hint="Полный номер карты не храним"
        onChange={(e) => onChange({ lastSymbols: e.target.value })}
        error={errors.lastSymbols}
      />
    );
  }

  const code = values.bankCode.trim();
  const codeHint = /^\d{4}$/.test(code) ? bankName(bankIdForCode(code)) : 'Например, 0800';
  return (
    <>
      <div className={styles.row2}>
        <Field
          label="Номер счёта"
          value={values.accountNumber}
          autoComplete="off"
          placeholder="19-123456789"
          onChange={(e) => onChange({ accountNumber: e.target.value })}
          error={errors.accountNumber}
          className={styles.grow}
        />
        <Field
          label="Код банка"
          value={values.bankCode}
          inputMode="numeric"
          maxLength={4}
          placeholder="0800"
          hint={errors.bankCode ? undefined : codeHint}
          onChange={(e) => onChange({ bankCode: e.target.value })}
          error={errors.bankCode}
          className={styles.code}
        />
      </div>
      <div className={styles.segments} role="radiogroup" aria-label="Вид счёта">
        {BANK_ACCOUNT_KINDS.map((option) => (
          <label
            key={option.id}
            className={
              values.kind === option.id ? `${styles.segment} ${styles.checked}` : styles.segment
            }
          >
            <input
              type="radio"
              className={styles.hidden}
              name={`${name}-kind`}
              checked={values.kind === option.id}
              onChange={() => onChange({ kind: option.id })}
            />
            {option.name}
          </label>
        ))}
      </div>
    </>
  );
}

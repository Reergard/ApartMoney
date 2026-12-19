import { currencySymbol } from '@apartmoney/core';
import { accountIdentity } from '../../services/accounts.service';
import { bankName } from '../../services/onboarding.service';
import { Field } from '../../shared/Field';
import type { StepProps } from '../OnboardingScreen';
import styles from '../Onboarding.module.css';

export function SalaryStep({ draft, change, errors }: StepProps) {
  return (
    <>
      <p className={styles.lead}>
        Период в приложении идёт от зарплаты до зарплаты. Без постоянной зарплаты — по месяцам.
      </p>

      <label className={styles.toggle}>
        <input
          type="checkbox"
          checked={!draft.hasSalary}
          onChange={(e) => change({ hasSalary: !e.target.checked })}
        />
        Постоянной зарплаты нет
      </label>

      {draft.hasSalary ? (
        <>
          <div className={styles.cardRow}>
            <Field
              label="Число месяца"
              value={draft.payday}
              inputMode="numeric"
              maxLength={2}
              placeholder="10"
              onChange={(e) => change({ payday: e.target.value })}
              error={errors.payday}
              className={styles.digits}
            />
            <Field
              label={`Сумма, ${currencySymbol(draft.currency)}`}
              value={draft.salary}
              inputMode="decimal"
              placeholder="30 000"
              onChange={(e) => change({ salary: e.target.value })}
              error={errors.salary}
              className={styles.grow}
            />
          </div>

          <fieldset className={styles.fieldset}>
            <legend className={styles.groupTitle}>На какой счёт приходит</legend>
            <div className={styles.choices}>
              {draft.accounts.map((account) => {
                const checked = draft.salaryAccountKey === account.key;
                return (
                  <label
                    key={account.key}
                    className={checked ? `${styles.choice} ${styles.checked}` : styles.choice}
                  >
                    <input
                      type="radio"
                      className={styles.hidden}
                      name="salary-account"
                      checked={checked}
                      onChange={() => change({ salaryAccountKey: account.key })}
                    />
                    <span>
                      {account.name || 'Без названия'}
                      <span className={styles.muted}>
                        {' '}
                        · {bankName(account.bankId)}
                        {accountIdentity(account) ? ` ${accountIdentity(account)}` : ''}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.salaryAccountKey ? (
              <p className={styles.error}>{errors.salaryAccountKey}</p>
            ) : null}
          </fieldset>
        </>
      ) : null}
    </>
  );
}

import type { BankId } from '@apartmoney/core';
import { BANK_OPTIONS } from '../../services/onboarding.service';
import { Icon } from '../../shared/Icon';
import type { StepProps } from '../OnboardingScreen';
import styles from '../Onboarding.module.css';

export function BanksStep({ draft, change, errors }: StepProps) {
  const toggle = (bank: BankId) =>
    change({
      banks: draft.banks.includes(bank)
        ? draft.banks.filter((b) => b !== bank)
        : [...draft.banks, bank],
    });

  return (
    <>
      <p className={styles.lead}>Отметь банки, где у тебя счета. Подключаться к банку не нужно.</p>
      <div className={styles.choices}>
        {BANK_OPTIONS.map((bank) => {
          const checked = draft.banks.includes(bank.id);
          return (
            <label
              key={bank.id}
              className={checked ? `${styles.choice} ${styles.checked}` : styles.choice}
            >
              <input
                type="checkbox"
                className={styles.hidden}
                checked={checked}
                onChange={() => toggle(bank.id)}
              />
              <span>
                {bank.name}
                {bank.note ? <span className={styles.muted}> · {bank.note}</span> : null}
              </span>
              {checked ? <Icon name="check" size="1.25rem" /> : null}
            </label>
          );
        })}
      </div>
      {errors.banks ? <p className={styles.error}>{errors.banks}</p> : null}
    </>
  );
}

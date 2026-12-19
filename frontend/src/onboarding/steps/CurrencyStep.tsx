import { CURRENCY_CODES, currencySymbol } from '@apartmoney/core';
import { Icon } from '../../shared/Icon';
import type { StepProps } from '../OnboardingScreen';
import styles from '../Onboarding.module.css';

export function CurrencyStep({ draft, change }: StepProps) {
  return (
    <>
      <p className={styles.lead}>
        Основная валюта счетов и итогов. В ней же введёшь остатки и зарплату. Валюту отдельного
        счёта можно будет поменять.
      </p>
      <div className={styles.grid} role="radiogroup" aria-label="Валюта">
        {CURRENCY_CODES.map((code) => {
          const checked = draft.currency === code;
          return (
            <label
              key={code}
              className={checked ? `${styles.choice} ${styles.checked}` : styles.choice}
            >
              <input
                type="radio"
                className={styles.hidden}
                name="currency"
                checked={checked}
                onChange={() => change({ currency: code })}
              />
              <span>
                {code} <span className={styles.muted}>{currencySymbol(code)}</span>
              </span>
              {checked ? <Icon name="check" size="1.25rem" /> : null}
            </label>
          );
        })}
      </div>
    </>
  );
}

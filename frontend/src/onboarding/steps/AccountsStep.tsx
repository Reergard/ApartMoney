import type { AccountKind, BankId } from '@apartmoney/core';
import {
  bankName,
  newDraftAccount,
  ONBOARDING_ACCOUNT_KINDS,
} from '../../services/onboarding.service';
import type { DraftAccount } from '../../services/onboarding.service';
import { Button } from '../../shared/Button';
import { Field } from '../../shared/Field';
import { Icon } from '../../shared/Icon';
import type { StepProps } from '../OnboardingScreen';
import styles from '../Onboarding.module.css';

export function AccountsStep({ draft, change, errors }: StepProps) {
  const update = (key: string, patch: Partial<DraftAccount>) =>
    change({ accounts: draft.accounts.map((a) => (a.key === key ? { ...a, ...patch } : a)) });
  const remove = (key: string) => change({ accounts: draft.accounts.filter((a) => a.key !== key) });
  const add = (bankId: BankId) =>
    change({ accounts: [...draft.accounts, newDraftAccount(bankId)] });

  return (
    <>
      <p className={styles.lead}>
        Последние цифры помогут узнать счёт в выписке. Полный номер не храним.
      </p>
      {draft.banks.map((bankId) => (
        <section key={bankId} className={styles.group}>
          <h2 className={styles.groupTitle}>{bankName(bankId)}</h2>
          {draft.accounts
            .filter((account) => account.bankId === bankId)
            .map((account) => (
              <div key={account.key} className={styles.card}>
                <div className={styles.cardRow}>
                  <Field
                    label="Название"
                    value={account.name}
                    onChange={(e) => update(account.key, { name: e.target.value })}
                    error={errors[`${account.key}.name`]}
                    className={styles.grow}
                  />
                  <Field
                    label="Последние цифры"
                    value={account.lastSymbols}
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="1234"
                    onChange={(e) => update(account.key, { lastSymbols: e.target.value })}
                    error={errors[`${account.key}.lastSymbols`]}
                    className={styles.digits}
                  />
                </div>
                <div className={styles.cardRow}>
                  <div className={styles.segments} role="radiogroup" aria-label="Тип">
                    {ONBOARDING_ACCOUNT_KINDS.map((kind) => (
                      <label
                        key={kind.id}
                        className={
                          account.kind === kind.id
                            ? `${styles.segment} ${styles.checked}`
                            : styles.segment
                        }
                      >
                        <input
                          type="radio"
                          className={styles.hidden}
                          name={`kind-${account.key}`}
                          checked={account.kind === kind.id}
                          onChange={() => update(account.key, { kind: kind.id as AccountKind })}
                        />
                        {kind.name}
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={styles.remove}
                    onClick={() => remove(account.key)}
                  >
                    <Icon name="close" size="1.25rem" label="Убрать счёт" />
                  </button>
                </div>
              </div>
            ))}
          <Button variant="ghost" onClick={() => add(bankId)}>
            <Icon name="plus" size="1.25rem" /> Ещё счёт или карта
          </Button>
        </section>
      ))}
      {errors.accounts ? <p className={styles.error}>{errors.accounts}</p> : null}
    </>
  );
}

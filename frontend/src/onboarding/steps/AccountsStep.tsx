import { currencySymbol } from '@apartmoney/core';
import type { AccountKind, BankId } from '@apartmoney/core';
import { AccountIdentityFields, AccountTabs } from '../../accounts/AccountIdentity';
import { bankName, newDraftAccount } from '../../services/onboarding.service';
import type { DraftAccount } from '../../services/onboarding.service';
import { Button } from '../../shared/Button';
import { Field } from '../../shared/Field';
import { Icon } from '../../shared/Icon';
import type { StepProps } from '../OnboardingScreen';
import styles from '../Onboarding.module.css';

const DEFAULT_NAMES: Record<'account' | 'card', string> = {
  account: 'Běžný účet',
  card: 'Karta',
};

export function AccountsStep({ draft, change, errors }: StepProps) {
  const update = (key: string, patch: Partial<DraftAccount>) =>
    change({ accounts: draft.accounts.map((a) => (a.key === key ? { ...a, ...patch } : a)) });
  const remove = (key: string) => change({ accounts: draft.accounts.filter((a) => a.key !== key) });
  const add = (bankId: BankId) =>
    change({ accounts: [...draft.accounts, newDraftAccount(bankId)] });

  /** Смена вкладки. Название по умолчанию меняется вместе с ней, своё — остаётся. */
  const switchKind = (account: DraftAccount, kind: AccountKind) => {
    const isDefaultName = Object.values(DEFAULT_NAMES).includes(account.name.trim());
    const name = isDefaultName ? DEFAULT_NAMES[kind === 'card' ? 'card' : 'account'] : account.name;
    update(account.key, { kind, name });
  };

  const fieldError = (account: DraftAccount) => ({
    lastSymbols: errors[`${account.key}.lastSymbols`],
    accountNumber: errors[`${account.key}.accountNumber`],
    bankCode: errors[`${account.key}.bankCode`],
  });

  return (
    <>
      <p className={styles.lead}>
        У счёта укажи номер и код банка, у карты — последние 4 цифры: по ним приложение узнает их в
        выписке. Остаток нужен, чтобы посчитать, хватит ли денег до зарплаты.
      </p>
      {draft.banks.map((bankId) => (
        <section key={bankId} className={styles.group}>
          <h2 className={styles.groupTitle}>{bankName(bankId)}</h2>
          {draft.accounts
            .filter((account) => account.bankId === bankId)
            .map((account) => (
              <div key={account.key} className={styles.card}>
                <div className={styles.cardRow}>
                  <div className={styles.grow}>
                    <AccountTabs
                      kind={account.kind}
                      name={`tab-${account.key}`}
                      onChange={(kind) => switchKind(account, kind)}
                    />
                  </div>
                  <button
                    type="button"
                    className={styles.remove}
                    onClick={() => remove(account.key)}
                  >
                    <Icon name="close" size="1.25rem" label="Убрать" />
                  </button>
                </div>
                <Field
                  label="Название"
                  value={account.name}
                  onChange={(e) => update(account.key, { name: e.target.value })}
                  error={errors[`${account.key}.name`]}
                />
                <AccountIdentityFields
                  values={account}
                  name={account.key}
                  errors={fieldError(account)}
                  onChange={(patch) => update(account.key, patch)}
                />
                <Field
                  label={`Сколько ${account.kind === 'card' ? 'на карте' : 'на счёте'} сейчас, ${currencySymbol(draft.currency)}`}
                  value={account.balance}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="как в приложении банка"
                  onChange={(e) => update(account.key, { balance: e.target.value })}
                  error={errors[`${account.key}.balance`]}
                />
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

import { useState } from 'react';
import { money } from '@apartmoney/core';
import type { Account, CurrencyCode } from '@apartmoney/core';
import {
  accountIdentity,
  accountKindName,
  draftFromAccount,
  emptyAccountDraft,
  freshnessView,
  isUnused,
  useAccountUsage,
  useCreateAccount,
  useRemoveAccount,
  useSaveBalance,
  useSetArchived,
  useUpdateAccount,
} from '../services/accounts.service';
import { bankName } from '../services/onboarding.service';
import { currentBalances, useTransactions } from '../services/transactions.service';
import { BottomSheet } from '../shared/BottomSheet';
import { Button } from '../shared/Button';
import { MoneyText } from '../shared/MoneyText';
import { AccountForm } from './AccountForm';
import { BalanceForm } from './BalanceForm';
import { FreshnessNote } from './FreshnessNote';
import styles from './Accounts.module.css';

/** Что открыто в панели: новый счёт или существующий (сразу на нужном виде). */
export type AccountSheetTarget =
  | { mode: 'create' }
  | { mode: 'account'; account: Account; view?: 'overview' | 'balance' };

type Props = {
  target: AccountSheetTarget | null;
  baseCurrency: CurrencyCode;
  onClose: () => void;
};

/**
 * Панель счёта. Содержимое пересоздаётся при каждом открытии (key),
 * поэтому формы начинают с актуальных данных без синхронизации в эффектах.
 */
export function AccountSheet({ target, baseCurrency, onClose }: Props) {
  const title =
    target === null ? '' : target.mode === 'create' ? 'Новый счёт' : target.account.name;
  return (
    <BottomSheet open={target !== null} onClose={onClose} title={title}>
      {target === null ? null : target.mode === 'create' ? (
        <CreateView baseCurrency={baseCurrency} onDone={onClose} />
      ) : (
        <AccountView
          key={target.account.id}
          account={target.account}
          initialView={target.view ?? 'overview'}
          onDone={onClose}
        />
      )}
    </BottomSheet>
  );
}

function CreateView({ baseCurrency, onDone }: { baseCurrency: CurrencyCode; onDone: () => void }) {
  const create = useCreateAccount();
  return (
    <AccountForm
      initial={emptyAccountDraft(baseCurrency)}
      submitLabel="Добавить счёт"
      isNew
      pending={create.isPending}
      error={errorText(create.error)}
      onSubmit={(draft) => create.mutate(draft, { onSuccess: onDone })}
      onCancel={onDone}
    />
  );
}

type View = 'overview' | 'balance' | 'edit' | 'confirmRemove';

function AccountView({
  account,
  initialView,
  onDone,
}: {
  account: Account;
  initialView: 'overview' | 'balance';
  onDone: () => void;
}) {
  const [view, setView] = useState<View>(initialView);
  const usage = useAccountUsage(account.id);
  const unused = usage.data ? isUnused(usage.data) : false;
  const update = useUpdateAccount();
  const saveBalance = useSaveBalance();
  const setArchived = useSetArchived();
  const remove = useRemoveAccount();
  const { data: transactions = [] } = useTransactions();
  const nowMinor = currentBalances([account], transactions).get(account.id) ?? account.balanceMinor;

  if (view === 'balance') {
    return (
      <BalanceForm
        account={account}
        pending={saveBalance.isPending}
        error={errorText(saveBalance.error)}
        onSubmit={(draft) => saveBalance.mutate({ account, draft }, { onSuccess: onDone })}
        onCancel={() => (initialView === 'balance' ? onDone() : setView('overview'))}
      />
    );
  }

  if (view === 'edit') {
    return (
      <AccountForm
        initial={draftFromAccount(account)}
        submitLabel="Сохранить"
        currencyLocked={!unused}
        pending={update.isPending}
        error={errorText(update.error)}
        onSubmit={(draft) => update.mutate({ id: account.id, draft }, { onSuccess: onDone })}
        onCancel={() => setView('overview')}
      />
    );
  }

  if (view === 'confirmRemove') {
    return (
      <div className={styles.stack}>
        <p>Счёт «{account.name}» удалится насовсем. Операций и платежей у него нет.</p>
        {remove.error ? <p className={styles.error}>{errorText(remove.error)}</p> : null}
        <div className={styles.actions}>
          <Button
            block
            disabled={remove.isPending}
            onClick={() => remove.mutate(account.id, { onSuccess: onDone })}
          >
            Удалить
          </Button>
          <Button variant="ghost" block onClick={() => setView('overview')}>
            Отмена
          </Button>
        </div>
      </div>
    );
  }

  const freshness = freshnessView(account);
  return (
    <div className={styles.stack}>
      <div className={styles.summary}>
        <span className={styles.muted}>
          {bankName(account.bankId)} · {accountKindName(account.kind)}
          {accountIdentity(account) ? ` · ${accountIdentity(account)}` : ''}
        </span>
        <MoneyText value={money(nowMinor, account.currency)} size="lg" />
        {nowMinor !== account.balanceMinor && account.balanceAsOf ? (
          <span className={styles.muted}>
            С учётом операций. Из банка:{' '}
            <MoneyText value={money(account.balanceMinor, account.currency)} size="sm" /> на{' '}
            {account.balanceAsOf.split('-').reverse().join('.')}
          </span>
        ) : null}
        <FreshnessNote freshness={freshness} />
      </div>

      <div className={styles.actions}>
        <Button block onClick={() => setView('balance')}>
          Обновить баланс
        </Button>
        <Button variant="secondary" block onClick={() => setView('edit')}>
          Изменить счёт
        </Button>
        <Button
          variant="secondary"
          block
          disabled={setArchived.isPending}
          onClick={() =>
            setArchived.mutate(
              { id: account.id, archived: !account.archived },
              { onSuccess: onDone },
            )
          }
        >
          {account.archived ? 'Вернуть из архива' : 'В архив'}
        </Button>
        {unused ? (
          <Button
            variant="ghost"
            block
            className={styles.danger}
            onClick={() => setView('confirmRemove')}
          >
            Удалить счёт
          </Button>
        ) : (
          <p className={styles.muted}>
            Счёт с операциями или платежами не удаляется, чтобы не потерять историю. Его можно
            убрать в архив.
          </p>
        )}
        {setArchived.error ? <p className={styles.error}>{errorText(setArchived.error)}</p> : null}
      </div>
    </div>
  );
}

function errorText(error: Error | null): string | undefined {
  return error ? error.message : undefined;
}

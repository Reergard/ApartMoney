import { useState } from 'react';
import { money } from '@apartmoney/core';
import type { Account, CurrencyCode } from '@apartmoney/core';
import { accountIdentity, freshnessView, useAccounts } from '../services/accounts.service';
import { bankName } from '../services/onboarding.service';
import { currentBalances, useTransactions } from '../services/transactions.service';
import { Button } from '../shared/Button';
import { Icon } from '../shared/Icon';
import { MoneyText } from '../shared/MoneyText';
import { AccountSheet } from './AccountSheet';
import type { AccountSheetTarget } from './AccountSheet';
import { FreshnessNote } from './FreshnessNote';
import styles from './Accounts.module.css';

/** Блок «Счета» во вкладке «Ещё»: список, добавление, архив. */
export function AccountsSection({ baseCurrency }: { baseCurrency: CurrencyCode }) {
  const { data: accounts = [] } = useAccounts({ includeArchived: true });
  const { data: transactions = [] } = useTransactions();
  const balances = currentBalances(accounts, transactions);
  const [target, setTarget] = useState<AccountSheetTarget | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const active = accounts.filter((a) => !a.archived);
  const archived = accounts.filter((a) => a.archived);

  return (
    <section className={styles.section}>
      <div className={styles.headingRow}>
        <h2 className={styles.heading}>Счета</h2>
        <Button variant="ghost" onClick={() => setTarget({ mode: 'create' })}>
          <Icon name="plus" size="1.25rem" /> Добавить
        </Button>
      </div>

      {active.length > 0 ? (
        <ul className={styles.list}>
          {active.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              balanceMinor={balances.get(account.id) ?? account.balanceMinor}
              onOpen={() => setTarget({ mode: 'account', account })}
            />
          ))}
        </ul>
      ) : (
        <p className={styles.muted}>Счетов нет. Добавь первый, чтобы считать баланс.</p>
      )}

      {archived.length > 0 ? (
        <>
          <Button variant="ghost" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Скрыть архив' : `Архив · ${archived.length}`}
          </Button>
          {showArchived ? (
            <ul className={`${styles.list} ${styles.archived}`}>
              {archived.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  balanceMinor={balances.get(account.id) ?? account.balanceMinor}
                  onOpen={() => setTarget({ mode: 'account', account })}
                />
              ))}
            </ul>
          ) : null}
        </>
      ) : null}

      <AccountSheet target={target} baseCurrency={baseCurrency} onClose={() => setTarget(null)} />
    </section>
  );
}

function AccountRow({
  account,
  balanceMinor,
  onOpen,
}: {
  account: Account;
  /** Остаток сейчас: подтверждённый плюс операции после него (считает core). */
  balanceMinor: number;
  onOpen: () => void;
}) {
  const freshness = freshnessView(account);
  return (
    <li className={styles.item}>
      <button type="button" className={styles.row} onClick={onOpen}>
        <span className={styles.rowMain}>
          <span className={styles.rowName}>{account.name}</span>
          <span className={styles.muted}>
            {bankName(account.bankId)}
            {accountIdentity(account) ? ` ${accountIdentity(account)}` : ''} · {account.currency}
          </span>
        </span>
        <span className={styles.rowSide}>
          <MoneyText
            value={money(balanceMinor, account.currency)}
            size="sm"
            tone={freshness.level === 'never' ? 'muted' : 'default'}
          />
          {account.archived ? (
            <span className={styles.muted}>В архиве</span>
          ) : (
            <FreshnessNote freshness={freshness} compact />
          )}
        </span>
      </button>
    </li>
  );
}

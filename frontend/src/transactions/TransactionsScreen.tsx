import { useState } from 'react';
import { takeSharedFile, useSharedFile } from '../import/sharedFiles';
import { money, todayIso } from '@apartmoney/core';
import type { Account, Id } from '@apartmoney/core';
import { useAccounts } from '../services/accounts.service';
import { useCategories } from '../services/categories.service';
import { periodSummary } from '../services/period.service';
import { useRates } from '../services/rates.service';
import { useSettings } from '../services/settings.service';
import {
  buildItems,
  groupByDay,
  periodCashFlow,
  transferSuggestions,
  useDismissTransfer,
  useLinkTransfer,
  useTransactions,
  useTransferDismissals,
} from '../services/transactions.service';
import type { TransactionItem } from '../services/transactions.service';
import { pluralRu } from '../shared/plural';
import { Button } from '../shared/Button';
import { Container } from '../shared/Container';
import { EmptyState } from '../shared/EmptyState';
import { Icon } from '../shared/Icon';
import { MoneyText } from '../shared/MoneyText';
import { ScreenHeader } from '../shared/ScreenHeader';
import { TransactionSheet } from './TransactionSheet';
import type { TransactionSheetTarget } from './TransactionSheet';
import styles from './Transactions.module.css';

/** Вкладка «Операции»: итог периода, предложения переводов, список по дням, ручной ввод. */
export function TransactionsScreen() {
  const { data: settings } = useSettings();
  const { data: accounts = [] } = useAccounts({ includeArchived: true });
  const { data: categories = [] } = useCategories();
  const { data: transactions = [] } = useTransactions();
  const { data: dismissed = [] } = useTransferDismissals();
  const { data: rates } = useRates();
  const [accountId, setAccountId] = useState<Id | null>(null);
  const [target, setTarget] = useState<TransactionSheetTarget | null>(null);

  const activeAccounts = accounts.filter((a) => !a.archived);

  // Файл из «Поделиться» открывает импорт сразу; забирается из очереди при закрытии панели.
  const shared = useSharedFile();
  const sheetTarget: TransactionSheetTarget | null =
    target ?? (shared ? { mode: 'create', accountId: '', file: shared } : null);
  const closeSheet = () => {
    if (shared) takeSharedFile();
    setTarget(null);
  };
  const today = todayIso();
  const base = settings?.baseCurrency ?? 'CZK';
  const { period } = periodSummary(settings ?? null, today);
  const flow = periodCashFlow(
    transactions,
    { start: period.start, end: today },
    base,
    rates?.tables ?? [],
    accountId,
  );
  const suggestions = transferSuggestions(transactions, dismissed, accountId);
  const groups = groupByDay(buildItems(transactions, accounts, categories, accountId), today);
  const accountName = (id: Id) => accounts.find((a) => a.id === id)?.name ?? 'Счёт';

  // Пока истории нет совсем, «Добавить» стоит по центру под пустым экраном, а не в шапке.
  const isEmpty = transactions.length === 0;
  const openCreate = () => setTarget({ mode: 'create', accountId: accountId ?? '' });
  const addButton = (
    <Button variant="ghost" disabled={activeAccounts.length === 0} onClick={openCreate}>
      <Icon name="plus" size="1.25rem" /> Добавить
    </Button>
  );

  return (
    <Container>
      <ScreenHeader title="Операции" action={isEmpty ? undefined : addButton} />

      {activeAccounts.length > 1 ? (
        <div className={styles.filters} role="radiogroup" aria-label="Счёт">
          <FilterChip
            label="Все счета"
            active={accountId === null}
            onClick={() => setAccountId(null)}
          />
          {activeAccounts.map((a) => (
            <FilterChip
              key={a.id}
              label={a.name}
              active={accountId === a.id}
              onClick={() => setAccountId(a.id)}
            />
          ))}
        </div>
      ) : null}

      {flow.incomeMinor > 0 || flow.expenseMinor > 0 ? (
        <section className={styles.flow} aria-label="Итог периода">
          <span className={styles.muted}>С {formatShort(period.start)} по сегодня</span>
          <div className={styles.flowRow}>
            <span>
              Пришло <MoneyText value={money(flow.incomeMinor, base)} size="sm" tone="ok" />
            </span>
            <span>
              Ушло <MoneyText value={money(flow.expenseMinor, base)} size="sm" />
            </span>
          </div>
          {flow.skipped > 0 ? (
            <span className={styles.muted}>
              Без {flow.skipped} {pluralRu(flow.skipped, 'операции', 'операций', 'операций')} в
              другой валюте: нет курса
            </span>
          ) : null}
        </section>
      ) : null}

      {suggestions.length > 0 ? (
        <TransferSuggestions suggestions={suggestions} accountName={accountName} />
      ) : null}

      {groups.length === 0 ? (
        <EmptyState
          icon="transactions"
          title="Операций пока нет"
          text={
            activeAccounts.length === 0
              ? 'Сначала добавь счёт во вкладке «Ещё».'
              : 'Внеси трату или доход вручную или загрузи выписку из банка.'
          }
          action={
            isEmpty && activeAccounts.length > 0 ? (
              <Button onClick={openCreate}>
                <Icon name="plus" size="1.25rem" /> Добавить
              </Button>
            ) : undefined
          }
        />
      ) : (
        groups.map((group) => (
          <section key={group.date} className={styles.day}>
            <h2 className={styles.dayTitle}>{group.label}</h2>
            <ul className={styles.list}>
              {group.items.map((item) => (
                <ItemRow
                  key={item.key}
                  item={item}
                  accountId={accountId}
                  onOpen={() => setTarget({ mode: 'item', item })}
                />
              ))}
            </ul>
          </section>
        ))
      )}

      <TransactionSheet
        target={sheetTarget}
        accounts={accounts}
        categories={categories}
        baseCurrency={base}
        onClose={closeSheet}
      />
    </Container>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      className={active ? `${styles.chip} ${styles.chipActive}` : styles.chip}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function ItemRow({
  item,
  accountId,
  onOpen,
}: {
  item: TransactionItem;
  accountId: Id | null;
  onOpen: () => void;
}) {
  if (item.type === 'transfer') {
    // С фильтром по счёту видно, ушли деньги с этого счёта или пришли на него.
    const leg =
      accountId === item.incoming.accountId
        ? item.incoming
        : accountId === item.outgoing.accountId
          ? item.outgoing
          : null;
    return (
      <li className={styles.item}>
        <button type="button" className={styles.row} onClick={onOpen}>
          <span className={styles.rowMain}>
            <span className={styles.rowName}>{item.outgoing.description || 'Перевод'}</span>
            <span className={styles.muted}>
              {nameOf(item.from)} → {nameOf(item.to)}
            </span>
          </span>
          <MoneyText
            value={money(
              leg ? leg.amountMinor : Math.abs(item.outgoing.amountMinor),
              leg ? leg.currency : item.outgoing.currency,
            )}
            size="sm"
            tone="muted"
            signed={leg !== null}
          />
        </button>
      </li>
    );
  }
  const t = item.transaction;
  return (
    <li className={styles.item}>
      <button type="button" className={styles.row} onClick={onOpen}>
        <span className={styles.rowMain}>
          <span className={styles.rowName}>
            {t.description || item.category?.name || 'Без категории'}
          </span>
          <span className={styles.muted}>
            {t.description ? `${item.category?.name ?? 'Без категории'} · ` : ''}
            {nameOf(item.account)}
            {t.note ? ' · есть заметка' : ''}
          </span>
          {t.needsCategoryReview ? <span className={styles.review}>Проверь категорию</span> : null}
        </span>
        <MoneyText
          value={money(t.amountMinor, t.currency)}
          size="sm"
          tone={t.amountMinor > 0 ? 'ok' : 'default'}
          signed
        />
      </button>
    </li>
  );
}

function TransferSuggestions({
  suggestions,
  accountName,
}: {
  suggestions: ReturnType<typeof transferSuggestions>;
  accountName: (id: Id) => string;
}) {
  const link = useLinkTransfer();
  const dismiss = useDismissTransfer();
  const busy = link.isPending || dismiss.isPending;
  return (
    <section className={styles.suggestions} aria-label="Похоже на переводы">
      <h2 className={styles.dayTitle}>Похоже на перевод между своими счетами</h2>
      <ul className={styles.list}>
        {suggestions.map((pair) => (
          <li key={`${pair.outgoing.id}>${pair.incoming.id}`} className={styles.suggestion}>
            <span className={styles.rowMain}>
              <MoneyText
                value={money(Math.abs(pair.outgoing.amountMinor), pair.outgoing.currency)}
                size="sm"
              />
              <span className={styles.muted}>
                {accountName(pair.outgoing.accountId)} → {accountName(pair.incoming.accountId)} ·{' '}
                {formatShort(pair.outgoing.bookedOn)}
                {pair.daysApart > 0 ? ` и ${formatShort(pair.incoming.bookedOn)}` : ''}
              </span>
            </span>
            <span className={styles.suggestionActions}>
              <Button disabled={busy} onClick={() => link.mutate(pair)}>
                Да, перевод
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => dismiss.mutate(pair)}>
                Нет
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function nameOf(account: Account | undefined): string {
  return account?.name ?? 'Счёт удалён';
}

/** 2026-03-05 → 05.03 */
function formatShort(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}.${m}`;
}

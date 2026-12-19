import { useState } from 'react';
import { money } from '@apartmoney/core';
import type { Account, Category, CurrencyCode } from '@apartmoney/core';
import { ImportPanel } from '../import/ImportPanel';
import type { PickedFile } from '../import/pickFile';
import {
  draftFromLegs,
  emptyTransactionDraft,
  useRemoveTransaction,
  useSaveTransaction,
  useUnlinkTransfer,
} from '../services/transactions.service';
import type { TransactionItem } from '../services/transactions.service';
import { BottomSheet } from '../shared/BottomSheet';
import { Button } from '../shared/Button';
import { MoneyText } from '../shared/MoneyText';
import { Tabs } from '../shared/Tabs';
import { TransactionForm } from './TransactionForm';
import styles from './Transactions.module.css';

export type TransactionSheetTarget =
  | { mode: 'create'; accountId: string; file?: PickedFile | null }
  | { mode: 'item'; item: TransactionItem };

type Props = {
  target: TransactionSheetTarget | null;
  accounts: readonly Account[];
  categories: readonly Category[];
  baseCurrency: CurrencyCode;
  onClose: () => void;
};

/** Панель операции: новая, просмотр, правка, удаление. Содержимое пересоздаётся при открытии. */
export function TransactionSheet({ target, accounts, categories, baseCurrency, onClose }: Props) {
  const title =
    target === null
      ? ''
      : target.mode === 'create'
        ? 'Добавить'
        : target.item.type === 'transfer'
          ? 'Перевод'
          : 'Операция';
  return (
    <BottomSheet open={target !== null} onClose={onClose} title={title}>
      {target === null ? null : target.mode === 'create' ? (
        <CreateView
          accountId={target.accountId}
          file={target.file ?? null}
          accounts={accounts.filter((a) => !a.archived)}
          categories={categories}
          baseCurrency={baseCurrency}
          onDone={onClose}
        />
      ) : (
        <ItemView
          key={target.item.key}
          item={target.item}
          accounts={accounts}
          categories={categories}
          onDone={onClose}
        />
      )}
    </BottomSheet>
  );
}

type CreateMode = 'manual' | 'file';

const CREATE_TABS: readonly { id: CreateMode; name: string }[] = [
  { id: 'manual', name: 'Вручную' },
  { id: 'file', name: 'Из файла' },
];

/** Новая операция: ввод вручную или загрузка выписки из файла. */
function CreateView({
  accountId,
  file,
  accounts,
  categories,
  baseCurrency,
  onDone,
}: {
  accountId: string;
  file: PickedFile | null;
  accounts: readonly Account[];
  categories: readonly Category[];
  baseCurrency: CurrencyCode;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<CreateMode>(file ? 'file' : 'manual');
  return (
    <div className={styles.stack}>
      <Tabs
        label="Как добавить"
        name="create-mode"
        options={CREATE_TABS}
        value={mode}
        onChange={setMode}
      />
      {mode === 'manual' ? (
        <ManualCreate
          accountId={accountId}
          accounts={accounts}
          categories={categories}
          onDone={onDone}
        />
      ) : (
        <ImportPanel
          accounts={accounts}
          baseCurrency={baseCurrency}
          initialFile={file}
          onDone={onDone}
        />
      )}
    </div>
  );
}

function ManualCreate({
  accountId,
  accounts,
  categories,
  onDone,
}: {
  accountId: string;
  accounts: readonly Account[];
  categories: readonly Category[];
  onDone: () => void;
}) {
  const save = useSaveTransaction();
  return (
    <TransactionForm
      initial={emptyTransactionDraft(
        accountId || (accounts.length === 1 ? (accounts[0]?.id ?? '') : ''),
      )}
      accounts={accounts}
      categories={categories}
      submitLabel="Сохранить"
      pending={save.isPending}
      error={save.error?.message}
      onSubmit={(draft) => save.mutate({ draft, editing: null }, { onSuccess: onDone })}
      onCancel={onDone}
    />
  );
}

type View = 'overview' | 'edit' | 'confirmRemove';

function ItemView({
  item,
  accounts,
  categories,
  onDone,
}: {
  item: TransactionItem;
  accounts: readonly Account[];
  categories: readonly Category[];
  onDone: () => void;
}) {
  const [view, setView] = useState<View>('overview');
  const save = useSaveTransaction();
  const remove = useRemoveTransaction();
  const unlink = useUnlinkTransfer();
  // В правке доступны активные счета и счета самой операции (даже если они в архиве).
  const usedIds = new Set(item.legs.map((t) => t.accountId));
  const formAccounts = accounts.filter((a) => !a.archived || usedIds.has(a.id));

  if (view === 'edit') {
    return (
      <TransactionForm
        initial={draftFromLegs(item.legs)}
        accounts={formAccounts}
        categories={categories}
        submitLabel="Сохранить"
        pending={save.isPending}
        error={save.error?.message}
        onSubmit={(draft) => save.mutate({ draft, editing: item.legs }, { onSuccess: onDone })}
        onCancel={() => setView('overview')}
      />
    );
  }

  if (view === 'confirmRemove') {
    return (
      <div className={styles.stack}>
        <p>
          {item.type === 'transfer'
            ? 'Перевод удалится с обоих счетов.'
            : 'Операция удалится насовсем.'}
        </p>
        {remove.error ? <p className={styles.error}>{remove.error.message}</p> : null}
        <div className={styles.actions}>
          <Button
            block
            disabled={remove.isPending}
            onClick={() => remove.mutate(item.legs, { onSuccess: onDone })}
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

  const first = item.legs[0];
  const imported = item.legs.some((t) => t.source !== 'manual');
  return (
    <div className={styles.stack}>
      <div className={styles.summary}>
        {item.type === 'transfer' ? (
          <>
            <MoneyText
              value={money(Math.abs(item.outgoing.amountMinor), item.outgoing.currency)}
              size="lg"
            />
            <span className={styles.muted}>
              {item.from?.name ?? 'Счёт удалён'} → {item.to?.name ?? 'Счёт удалён'}
            </span>
            {item.incoming.currency !== item.outgoing.currency ? (
              <span className={styles.muted}>
                Пришло:{' '}
                <MoneyText
                  value={money(item.incoming.amountMinor, item.incoming.currency)}
                  size="sm"
                />
              </span>
            ) : null}
            <span className={styles.muted}>Не доход и не расход</span>
          </>
        ) : (
          <>
            <MoneyText
              value={money(item.transaction.amountMinor, item.transaction.currency)}
              size="lg"
              tone={item.transaction.amountMinor > 0 ? 'ok' : 'default'}
              signed
            />
            <span className={styles.muted}>
              {item.category?.name ?? 'Без категории'} · {item.account?.name ?? 'Счёт удалён'}
            </span>
          </>
        )}
        <span className={styles.muted}>{first.bookedOn.split('-').reverse().join('.')}</span>
        {first.description ? <span>{first.description}</span> : null}
        {first.note ? <span className={styles.note}>{first.note}</span> : null}
        {imported ? <span className={styles.muted}>Из выписки</span> : null}
      </div>

      <div className={styles.actions}>
        <Button block onClick={() => setView('edit')}>
          Изменить
        </Button>
        {item.type === 'transfer' ? (
          <Button
            variant="secondary"
            block
            disabled={unlink.isPending}
            onClick={() => unlink.mutate(item.legs, { onSuccess: onDone })}
          >
            Это не перевод
          </Button>
        ) : null}
        <Button
          variant="ghost"
          block
          className={styles.danger}
          onClick={() => setView('confirmRemove')}
        >
          Удалить
        </Button>
        {unlink.error ? <p className={styles.error}>{unlink.error.message}</p> : null}
      </div>
    </div>
  );
}

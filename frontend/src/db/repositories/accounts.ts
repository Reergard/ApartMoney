import type { Account, AccountKind, BankId, Id } from '@apartmoney/core';
import type { SqlRow } from '../driver';
import { DbError } from '../driver';
import type { RepoContext } from '../context';
import {
  enumValues,
  readBool,
  readCurrency,
  readEnum,
  readInt,
  readText,
  readTextOrNull,
  toBool,
  writeInt,
} from '../rows';

export const BANK_IDS = enumValues<BankId>()([
  'ceska_sporitelna',
  'csob',
  'komercni',
  'raiffeisen',
  'moneta',
  'unicredit',
  'fio',
  'air',
  'mbank',
  'other',
]);
export const ACCOUNT_KINDS = enumValues<AccountKind>()([
  'checking',
  'card',
  'savings',
  'cash',
  'investment',
  'loan',
]);

/** `balanceSetAt` ставит сама база: при создании с остатком и в `setBalance`. */
export type NewAccount = Omit<Account, 'id' | 'balanceSetAt'>;

export type AccountUsage = {
  transactions: number;
  recurringPayments: number;
  paymentInstances: number;
};

const COLUMNS = `id, bank_id, name, last_symbols, currency, kind, balance_minor, balance_as_of, note,
  is_business, is_shared, include_in_net_worth, archived, account_number, bank_code, balance_set_at`;

export function accountsRepository({ db, newId, now }: RepoContext) {
  return {
    async list(options: { includeArchived?: boolean } = {}): Promise<Account[]> {
      const where = options.includeArchived ? '' : 'WHERE archived = 0';
      const rows = await db.all(
        `SELECT ${COLUMNS} FROM accounts ${where} ORDER BY archived, created_at, id`,
      );
      return rows.map(fromRow);
    },

    async get(id: Id): Promise<Account | null> {
      const row = await db.get(`SELECT ${COLUMNS} FROM accounts WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    async create(input: NewAccount): Promise<Account> {
      const at = now();
      const account: Account = {
        ...input,
        id: newId(),
        balanceSetAt: input.balanceAsOf === null ? null : at,
      };
      await db.run(
        `INSERT INTO accounts (${COLUMNS}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...toRow(account), at, at],
      );
      return account;
    },

    /** Правка полей счёта. Момент ввода остатка (`balance_set_at`) не меняется. */
    async update(account: Account): Promise<void> {
      const [id, ...rest] = toRow(account).slice(0, -1);
      const { changes } = await db.run(
        `UPDATE accounts SET bank_id = ?, name = ?, last_symbols = ?, currency = ?, kind = ?, balance_minor = ?,
           balance_as_of = ?, note = ?, is_business = ?, is_shared = ?, include_in_net_worth = ?, archived = ?,
           account_number = ?, bank_code = ?, updated_at = ?
         WHERE id = ?`,
        [...rest, now(), id],
      );
      if (changes === 0) throw new DbError(`счёт ${account.id} не найден`);
    },

    /** Ручное подтверждение остатка: сумма и дата, на которую она верна. */
    async setBalance(id: Id, balanceMinor: number, asOf: string): Promise<void> {
      const { changes } = await db.run(
        'UPDATE accounts SET balance_minor = ?, balance_as_of = ?, balance_set_at = ?, updated_at = ? WHERE id = ?',
        [writeInt(balanceMinor, 'balanceMinor'), asOf, now(), now(), id],
      );
      if (changes === 0) throw new DbError(`счёт ${id} не найден`);
    },

    /** Что привязано к счёту. Пока есть хоть что-то, удалить счёт нельзя — только в архив. */
    async usage(id: Id): Promise<AccountUsage> {
      const row = await db.get(
        `SELECT
           (SELECT count(*) FROM transactions WHERE account_id = ?) AS transactions,
           (SELECT count(*) FROM recurring_payments WHERE account_id = ?) AS recurring_payments,
           (SELECT count(*) FROM payment_instances WHERE account_id = ?) AS payment_instances`,
        [id, id, id],
      );
      return {
        transactions: readInt(row?.transactions ?? 0, 'usage.transactions'),
        recurringPayments: readInt(row?.recurring_payments ?? 0, 'usage.recurring_payments'),
        paymentInstances: readInt(row?.payment_instances ?? 0, 'usage.payment_instances'),
      };
    },

    /**
     * Удаляет пустой счёт (заведён по ошибке). Счёт с операциями или платежами
     * база не даст удалить (ON DELETE RESTRICT) — такой счёт уходит в архив.
     * Если это был счёт зарплаты, настройка зарплаты очищается сама (ON DELETE SET NULL).
     */
    async remove(id: Id): Promise<void> {
      const { changes } = await db.run('DELETE FROM accounts WHERE id = ?', [id]);
      if (changes === 0) throw new DbError(`счёт ${id} не найден`);
    },

    /** Счёт не удаляется: архив прячет его, история операций остаётся. */
    async setArchived(id: Id, archived: boolean): Promise<void> {
      const { changes } = await db.run(
        'UPDATE accounts SET archived = ?, updated_at = ? WHERE id = ?',
        [toBool(archived), now(), id],
      );
      if (changes === 0) throw new DbError(`счёт ${id} не найден`);
    },
  };
}

export type AccountsRepository = ReturnType<typeof accountsRepository>;

function toRow(a: Account) {
  return [
    a.id,
    a.bankId,
    a.name,
    a.lastSymbols,
    a.currency,
    a.kind,
    writeInt(a.balanceMinor, 'balanceMinor'),
    a.balanceAsOf,
    a.note,
    toBool(a.isBusiness),
    toBool(a.isShared),
    toBool(a.includeInNetWorth),
    toBool(a.archived),
    a.accountNumber,
    a.bankCode,
    // Последним: update() отрезает его, момент ввода остатка меняет только setBalance().
    a.balanceSetAt,
  ] as const;
}

function fromRow(row: SqlRow): Account {
  return {
    id: readText(row.id, 'accounts.id'),
    bankId: readEnum(row.bank_id, BANK_IDS, 'accounts.bank_id'),
    name: readText(row.name, 'accounts.name'),
    lastSymbols: readText(row.last_symbols, 'accounts.last_symbols'),
    currency: readCurrency(row.currency, 'accounts.currency'),
    kind: readEnum(row.kind, ACCOUNT_KINDS, 'accounts.kind'),
    balanceMinor: readInt(row.balance_minor, 'accounts.balance_minor'),
    balanceAsOf: readTextOrNull(row.balance_as_of, 'accounts.balance_as_of'),
    note: readText(row.note, 'accounts.note'),
    isBusiness: readBool(row.is_business, 'accounts.is_business'),
    isShared: readBool(row.is_shared, 'accounts.is_shared'),
    includeInNetWorth: readBool(row.include_in_net_worth, 'accounts.include_in_net_worth'),
    archived: readBool(row.archived, 'accounts.archived'),
    accountNumber: readText(row.account_number, 'accounts.account_number'),
    bankCode: readText(row.bank_code, 'accounts.bank_code'),
    balanceSetAt: readTextOrNull(row.balance_set_at, 'accounts.balance_set_at'),
  };
}

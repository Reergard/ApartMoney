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

export const BANK_IDS = enumValues<BankId>()(['ceska_sporitelna', 'raiffeisen', 'other']);
export const ACCOUNT_KINDS = enumValues<AccountKind>()([
  'checking',
  'card',
  'savings',
  'cash',
  'investment',
  'loan',
]);

export type NewAccount = Omit<Account, 'id'>;

const COLUMNS = `id, bank_id, name, last_symbols, currency, kind, balance_minor, balance_as_of, note,
  is_business, is_shared, include_in_net_worth, archived`;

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
      const account: Account = { ...input, id: newId() };
      const at = now();
      await db.run(
        `INSERT INTO accounts (${COLUMNS}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...toRow(account), at, at],
      );
      return account;
    },

    async update(account: Account): Promise<void> {
      const [id, ...rest] = toRow(account);
      const { changes } = await db.run(
        `UPDATE accounts SET bank_id = ?, name = ?, last_symbols = ?, currency = ?, kind = ?, balance_minor = ?,
           balance_as_of = ?, note = ?, is_business = ?, is_shared = ?, include_in_net_worth = ?, archived = ?,
           updated_at = ?
         WHERE id = ?`,
        [...rest, now(), id],
      );
      if (changes === 0) throw new DbError(`счёт ${account.id} не найден`);
    },

    /** Ручное подтверждение остатка: сумма и дата, на которую она верна. */
    async setBalance(id: Id, balanceMinor: number, asOf: string): Promise<void> {
      const { changes } = await db.run(
        'UPDATE accounts SET balance_minor = ?, balance_as_of = ?, updated_at = ? WHERE id = ?',
        [writeInt(balanceMinor, 'balanceMinor'), asOf, now(), id],
      );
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
  };
}

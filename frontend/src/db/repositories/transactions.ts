import type { Id, Transaction, TransactionSource, TransactionStatus } from '@apartmoney/core';
import type { SqlRow, SqlValue } from '../driver';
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

export const TRANSACTION_STATUSES = enumValues<TransactionStatus>()(['pending', 'posted']);
export const TRANSACTION_SOURCES = enumValues<TransactionSource>()([
  'manual',
  'file',
  'screenshot',
  'receipt',
]);

/** `createdAt` ставит база в момент записи. */
export type NewTransaction = Omit<Transaction, 'id' | 'createdAt'>;

/** Границы включительно, даты YYYY-MM-DD. */
export type TransactionFilter = {
  accountId?: Id;
  from?: string;
  to?: string;
};

const COLUMNS = `id, account_id, amount_minor, currency, booked_on, description, note, category_id, status, source,
  external_id, transfer_group_id, project_id, needs_category_review`;

/** При чтении нужен ещё момент записи: по нему «остаток сейчас» решает, учтена ли операция банком. */
const READ_COLUMNS = `${COLUMNS}, created_at`;

const INSERT = `INSERT INTO transactions (${COLUMNS}, created_at, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export function transactionsRepository({ db, newId, now }: RepoContext) {
  return {
    async get(id: Id): Promise<Transaction | null> {
      const row = await db.get(`SELECT ${READ_COLUMNS} FROM transactions WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    /** Операции по дате, от старых к новым. */
    async list(filter: TransactionFilter = {}): Promise<Transaction[]> {
      const where: string[] = [];
      const params: SqlValue[] = [];
      if (filter.accountId !== undefined) {
        where.push('account_id = ?');
        params.push(filter.accountId);
      }
      if (filter.from !== undefined) {
        where.push('booked_on >= ?');
        params.push(filter.from);
      }
      if (filter.to !== undefined) {
        where.push('booked_on <= ?');
        params.push(filter.to);
      }
      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = await db.all(
        `SELECT ${READ_COLUMNS} FROM transactions ${clause} ORDER BY booked_on, created_at, id`,
        params,
      );
      return rows.map(fromRow);
    },

    /** Обе ноги внутреннего перевода. */
    async listTransferGroup(transferGroupId: Id): Promise<Transaction[]> {
      const rows = await db.all(
        `SELECT ${READ_COLUMNS} FROM transactions WHERE transfer_group_id = ? ORDER BY amount_minor, id`,
        [transferGroupId],
      );
      return rows.map(fromRow);
    },

    /** Операции из выписки с этим id банка. Пригодится для дедупликации на этапе импорта. */
    async findByExternalId(accountId: Id, externalId: string): Promise<Transaction[]> {
      const rows = await db.all(
        `SELECT ${READ_COLUMNS} FROM transactions WHERE account_id = ? AND external_id = ?`,
        [accountId, externalId],
      );
      return rows.map(fromRow);
    },

    async create(input: NewTransaction): Promise<Transaction> {
      const at = now();
      const transaction: Transaction = { ...input, id: newId(), createdAt: at };
      await db.run(INSERT, [...toRow(transaction), at, at]);
      return transaction;
    },

    async update(transaction: Transaction): Promise<void> {
      const [id, ...rest] = toRow(transaction);
      const { changes } = await db.run(
        `UPDATE transactions SET account_id = ?, amount_minor = ?, currency = ?, booked_on = ?, description = ?, note = ?,
           category_id = ?, status = ?, source = ?, external_id = ?, transfer_group_id = ?, project_id = ?,
           needs_category_review = ?, updated_at = ?
         WHERE id = ?`,
        [...rest, now(), id],
      );
      if (changes === 0) throw new DbError(`операция ${transaction.id} не найдена`);
    },

    /**
     * Связывает операции в перевод (общий id) или развязывает (null).
     * У перевода категории нет. Развязанной операции категорию нужно выбрать заново,
     * поэтому она помечается «проверь категорию».
     */
    async setTransferGroup(ids: readonly Id[], transferGroupId: Id | null): Promise<void> {
      const review = transferGroupId === null ? 1 : 0;
      for (const id of ids) {
        const { changes } = await db.run(
          `UPDATE transactions SET transfer_group_id = ?, category_id = NULL, needs_category_review = ?,
             updated_at = ? WHERE id = ?`,
          [transferGroupId, review, now(), id],
        );
        if (changes === 0) throw new DbError(`операция ${id} не найдена`);
      }
    },

    /** Если операция была сопоставлена с платежом, ссылка у платежа обнулится. */
    async remove(id: Id): Promise<void> {
      await db.run('DELETE FROM transactions WHERE id = ?', [id]);
    },
  };
}

export type TransactionsRepository = ReturnType<typeof transactionsRepository>;

function toRow(t: Transaction) {
  return [
    t.id,
    t.accountId,
    writeInt(t.amountMinor, 'amountMinor'),
    t.currency,
    t.bookedOn,
    t.description,
    t.note,
    t.categoryId,
    t.status,
    t.source,
    t.externalId,
    t.transferGroupId,
    t.projectId,
    toBool(t.needsCategoryReview),
  ] as const;
}

function fromRow(row: SqlRow): Transaction {
  return {
    id: readText(row.id, 'transactions.id'),
    accountId: readText(row.account_id, 'transactions.account_id'),
    amountMinor: readInt(row.amount_minor, 'transactions.amount_minor'),
    currency: readCurrency(row.currency, 'transactions.currency'),
    bookedOn: readText(row.booked_on, 'transactions.booked_on'),
    description: readText(row.description, 'transactions.description'),
    note: readText(row.note, 'transactions.note'),
    categoryId: readTextOrNull(row.category_id, 'transactions.category_id'),
    status: readEnum(row.status, TRANSACTION_STATUSES, 'transactions.status'),
    source: readEnum(row.source, TRANSACTION_SOURCES, 'transactions.source'),
    externalId: readTextOrNull(row.external_id, 'transactions.external_id'),
    transferGroupId: readTextOrNull(row.transfer_group_id, 'transactions.transfer_group_id'),
    projectId: readTextOrNull(row.project_id, 'transactions.project_id'),
    needsCategoryReview: readBool(row.needs_category_review, 'transactions.needs_category_review'),
    createdAt: readText(row.created_at, 'transactions.created_at'),
  };
}

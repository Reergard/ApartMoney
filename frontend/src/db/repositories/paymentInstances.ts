import type { Id, PaymentInstance, PaymentInstanceStatus } from '@apartmoney/core';
import type { SqlRow, SqlValue } from '../driver';
import { DbError } from '../driver';
import type { RepoContext } from '../context';
import {
  enumValues,
  readCurrency,
  readEnum,
  readInt,
  readText,
  readTextOrNull,
  writeInt,
} from '../rows';

export const PAYMENT_INSTANCE_STATUSES = enumValues<PaymentInstanceStatus>()([
  'unsent',
  'in_transit',
  'paid',
  'skipped',
]);

export type NewPaymentInstance = Omit<PaymentInstance, 'id'>;

/** Границы включительно, даты YYYY-MM-DD. */
export type PaymentInstanceFilter = {
  accountId?: Id;
  templateId?: Id;
  from?: string;
  to?: string;
};

const COLUMNS =
  'id, template_id, account_id, period_key, due_on, amount_minor, currency, status, matched_transaction_id';

export function paymentInstancesRepository({ db, newId, now }: RepoContext) {
  return {
    async get(id: Id): Promise<PaymentInstance | null> {
      const row = await db.get(`SELECT ${COLUMNS} FROM payment_instances WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    /** Экземпляры по сроку, от ближних к дальним. */
    async list(filter: PaymentInstanceFilter = {}): Promise<PaymentInstance[]> {
      const where: string[] = [];
      const params: SqlValue[] = [];
      if (filter.accountId !== undefined) {
        where.push('account_id = ?');
        params.push(filter.accountId);
      }
      if (filter.templateId !== undefined) {
        where.push('template_id = ?');
        params.push(filter.templateId);
      }
      if (filter.from !== undefined) {
        where.push('due_on >= ?');
        params.push(filter.from);
      }
      if (filter.to !== undefined) {
        where.push('due_on <= ?');
        params.push(filter.to);
      }
      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = await db.all(
        `SELECT ${COLUMNS} FROM payment_instances ${clause} ORDER BY due_on, id`,
        params,
      );
      return rows.map(fromRow);
    },

    /**
     * Создаёт экземпляр, если для этого шаблона и периода его ещё нет.
     * Повторная генерация безопасна: вернёт тот, что уже лежит в базе, не меняя его статус.
     */
    async ensure(
      input: NewPaymentInstance,
    ): Promise<{ instance: PaymentInstance; created: boolean }> {
      const at = now();
      const id = newId();
      const { changes } = await db.run(
        `INSERT INTO payment_instances (${COLUMNS}, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (template_id, period_key) DO NOTHING`,
        [
          id,
          input.templateId,
          input.accountId,
          input.periodKey,
          input.dueOn,
          writeInt(input.amountMinor, 'amountMinor'),
          input.currency,
          input.status,
          input.matchedTransactionId,
          at,
          at,
        ],
      );
      if (changes > 0) return { instance: { ...input, id }, created: true };
      const row = await db.get(
        `SELECT ${COLUMNS} FROM payment_instances WHERE template_id = ? AND period_key = ?`,
        [input.templateId, input.periodKey],
      );
      if (!row) throw new DbError('экземпляр платежа не создан и не найден');
      return { instance: fromRow(row), created: false };
    },

    /** Смена статуса. Для «Оплачено» можно сразу указать найденную операцию. */
    async setStatus(
      id: Id,
      status: PaymentInstanceStatus,
      matchedTransactionId: Id | null = null,
    ): Promise<void> {
      const { changes } = await db.run(
        'UPDATE payment_instances SET status = ?, matched_transaction_id = ?, updated_at = ? WHERE id = ?',
        [status, matchedTransactionId, now(), id],
      );
      if (changes === 0) throw new DbError(`экземпляр платежа ${id} не найден`);
    },

    /** Правка суммы или срока одного экземпляра, не трогая шаблон. */
    async update(instance: PaymentInstance): Promise<void> {
      const { changes } = await db.run(
        `UPDATE payment_instances SET due_on = ?, amount_minor = ?, currency = ?, status = ?, matched_transaction_id = ?,
           updated_at = ?
         WHERE id = ?`,
        [
          instance.dueOn,
          writeInt(instance.amountMinor, 'amountMinor'),
          instance.currency,
          instance.status,
          instance.matchedTransactionId,
          now(),
          instance.id,
        ],
      );
      if (changes === 0) throw new DbError(`экземпляр платежа ${instance.id} не найден`);
    },

    async remove(id: Id): Promise<void> {
      await db.run('DELETE FROM payment_instances WHERE id = ?', [id]);
    },
  };
}

export type PaymentInstancesRepository = ReturnType<typeof paymentInstancesRepository>;

function fromRow(row: SqlRow): PaymentInstance {
  return {
    id: readText(row.id, 'payment_instances.id'),
    templateId: readText(row.template_id, 'payment_instances.template_id'),
    accountId: readText(row.account_id, 'payment_instances.account_id'),
    periodKey: readText(row.period_key, 'payment_instances.period_key'),
    dueOn: readText(row.due_on, 'payment_instances.due_on'),
    amountMinor: readInt(row.amount_minor, 'payment_instances.amount_minor'),
    currency: readCurrency(row.currency, 'payment_instances.currency'),
    status: readEnum(row.status, PAYMENT_INSTANCE_STATUSES, 'payment_instances.status'),
    matchedTransactionId: readTextOrNull(
      row.matched_transaction_id,
      'payment_instances.matched_transaction_id',
    ),
  };
}

import type { Id, IsoWeekday, Recurrence, RecurringPayment } from '@apartmoney/core';
import type { SqlRow } from '../driver';
import { DbError } from '../driver';
import type { RepoContext } from '../context';
import {
  readBool,
  readCurrency,
  readInt,
  readIntOrNull,
  readText,
  readTextOrNull,
  toBool,
  writeInt,
} from '../rows';

export type NewRecurringPayment = Omit<RecurringPayment, 'id'>;

const COLUMNS = `id, account_id, name, amount_minor, currency, recurrence_kind, weekday, day_of_month, month,
  starts_on, ends_on, paused, note, match_hint`;

export function recurringPaymentsRepository({ db, newId, now }: RepoContext) {
  return {
    async list(
      options: { accountId?: Id; includePaused?: boolean } = {},
    ): Promise<RecurringPayment[]> {
      const where: string[] = [];
      const params: string[] = [];
      if (options.accountId !== undefined) {
        where.push('account_id = ?');
        params.push(options.accountId);
      }
      if (!options.includePaused) where.push('paused = 0');
      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const rows = await db.all(
        `SELECT ${COLUMNS} FROM recurring_payments ${clause} ORDER BY name, id`,
        params,
      );
      return rows.map(fromRow);
    },

    async get(id: Id): Promise<RecurringPayment | null> {
      const row = await db.get(`SELECT ${COLUMNS} FROM recurring_payments WHERE id = ?`, [id]);
      return row ? fromRow(row) : null;
    },

    async create(input: NewRecurringPayment): Promise<RecurringPayment> {
      const payment: RecurringPayment = { ...input, id: newId() };
      const at = now();
      await db.run(
        `INSERT INTO recurring_payments (${COLUMNS}, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [...toRow(payment), at, at],
      );
      return payment;
    },

    async update(payment: RecurringPayment): Promise<void> {
      const [id, ...rest] = toRow(payment);
      const { changes } = await db.run(
        `UPDATE recurring_payments SET account_id = ?, name = ?, amount_minor = ?, currency = ?, recurrence_kind = ?,
           weekday = ?, day_of_month = ?, month = ?, starts_on = ?, ends_on = ?, paused = ?, note = ?, match_hint = ?,
           updated_at = ?
         WHERE id = ?`,
        [...rest, now(), id],
      );
      if (changes === 0) throw new DbError(`платёж ${payment.id} не найден`);
    },

    /** Удаляет шаблон вместе с его экземплярами. Чтобы сохранить историю, ставь paused. */
    async remove(id: Id): Promise<void> {
      await db.run('DELETE FROM recurring_payments WHERE id = ?', [id]);
    },
  };
}

export type RecurringPaymentsRepository = ReturnType<typeof recurringPaymentsRepository>;

function recurrenceColumns(
  r: Recurrence,
): [kind: string, weekday: number | null, day: number | null, month: number | null] {
  switch (r.kind) {
    case 'weekly':
      return ['weekly', r.weekday, null, null];
    case 'monthly':
    case 'quarterly':
      return [r.kind, null, r.dayOfMonth, null];
    case 'yearly':
      return ['yearly', null, r.dayOfMonth, r.month];
  }
}

function readRecurrence(row: SqlRow): Recurrence {
  const kind = readText(row.recurrence_kind, 'recurring_payments.recurrence_kind');
  const weekday = readIntOrNull(row.weekday, 'recurring_payments.weekday');
  const day = readIntOrNull(row.day_of_month, 'recurring_payments.day_of_month');
  const month = readIntOrNull(row.month, 'recurring_payments.month');
  if (kind === 'weekly' && weekday !== null && weekday >= 1 && weekday <= 7) {
    return { kind, weekday: weekday as IsoWeekday };
  }
  if ((kind === 'monthly' || kind === 'quarterly') && day !== null)
    return { kind, dayOfMonth: day };
  if (kind === 'yearly' && day !== null && month !== null) return { kind, month, dayOfMonth: day };
  throw new DbError(`recurring_payments: повтор «${kind}» записан не полностью`);
}

function toRow(p: RecurringPayment) {
  const [kind, weekday, day, month] = recurrenceColumns(p.recurrence);
  return [
    p.id,
    p.accountId,
    p.name,
    writeInt(p.amountMinor, 'amountMinor'),
    p.currency,
    kind,
    weekday,
    day,
    month,
    p.startsOn,
    p.endsOn,
    toBool(p.paused),
    p.note,
    p.matchHint,
  ] as const;
}

function fromRow(row: SqlRow): RecurringPayment {
  return {
    id: readText(row.id, 'recurring_payments.id'),
    accountId: readText(row.account_id, 'recurring_payments.account_id'),
    name: readText(row.name, 'recurring_payments.name'),
    amountMinor: readInt(row.amount_minor, 'recurring_payments.amount_minor'),
    currency: readCurrency(row.currency, 'recurring_payments.currency'),
    recurrence: readRecurrence(row),
    startsOn: readText(row.starts_on, 'recurring_payments.starts_on'),
    endsOn: readTextOrNull(row.ends_on, 'recurring_payments.ends_on'),
    paused: readBool(row.paused, 'recurring_payments.paused'),
    note: readText(row.note, 'recurring_payments.note'),
    matchHint: readText(row.match_hint, 'recurring_payments.match_hint'),
  };
}

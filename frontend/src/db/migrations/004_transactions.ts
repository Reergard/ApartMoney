import type { Migration } from './types';

/*
 * Этап 5: операции, категории, внутренние переводы, курсы валют.
 * - Базовый набор категорий (is_system = 1). Список заморожен здесь, а не берётся из core:
 *   миграция должна давать одинаковый результат и через год. Тот же набор — DEFAULT_CATEGORIES в core.
 * - exchange_rates: курсы ČNB по дням, курс в тысячных долях кроны за `amount` единиц.
 *   source = 'cnb' (скачан) или 'manual' (введён руками, когда сети нет).
 * - accounts.balance_set_at: когда ввели остаток. Операции того же дня, внесённые позже,
 *   прибавляются к «остатку сейчас». Старым счетам ставится момент последней правки.
 * - dismissed_transfer_pairs: пары «похоже на перевод», от которых человек отказался,
 *   чтобы предложение не возвращалось.
 */

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const DATE = (column: string) => `${column} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`;

export const migration004: Migration = {
  version: 4,
  name: 'transactions_stage5',
  sql: `
INSERT OR IGNORE INTO categories (id, name, kind, is_system, created_at, updated_at) VALUES
  ('sys-groceries', 'Продукты', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-cafe', 'Кафе и рестораны', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-housing', 'Жильё', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-utilities', 'Коммунальные', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-transport', 'Транспорт', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-telecom', 'Связь и интернет', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-health', 'Здоровье', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-clothes', 'Одежда', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-subscriptions', 'Подписки', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-loans', 'Кредиты', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-taxes', 'Налоги и страховки', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-fun', 'Развлечения', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-gifts', 'Подарки', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-investments', 'Инвестиции', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-other-expense', 'Прочее', 'expense', 1, ${NOW}, ${NOW}),
  ('sys-salary', 'Зарплата', 'income', 1, ${NOW}, ${NOW}),
  ('sys-refund', 'Возврат', 'income', 1, ${NOW}, ${NOW}),
  ('sys-other-income', 'Прочий доход', 'income', 1, ${NOW}, ${NOW});

ALTER TABLE accounts ADD COLUMN balance_set_at TEXT;

UPDATE accounts SET balance_set_at = updated_at WHERE balance_as_of IS NOT NULL;

CREATE TABLE exchange_rates (
  rate_date   TEXT NOT NULL CHECK (${DATE('rate_date')}),
  currency    TEXT NOT NULL CHECK (length(currency) = 3 AND currency = upper(currency) AND currency <> 'CZK'),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  rate_milli  INTEGER NOT NULL CHECK (rate_milli > 0),
  source      TEXT NOT NULL CHECK (source IN ('cnb', 'manual')),
  created_at  TEXT NOT NULL,
  PRIMARY KEY (rate_date, currency)
) STRICT;

CREATE TABLE dismissed_transfer_pairs (
  outgoing_id  TEXT NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
  incoming_id  TEXT NOT NULL REFERENCES transactions (id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  PRIMARY KEY (outgoing_id, incoming_id)
) STRICT;

CREATE INDEX dismissed_transfer_pairs_incoming ON dismissed_transfer_pairs (incoming_id);
`,
};

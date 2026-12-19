import type { Migration } from './types';

/*
 * Схема v1 по docs/DATA_MODEL.md.
 *
 * STRICT-таблицы не дают положить дробь в INTEGER и текст в число.
 * Деньги — INTEGER в минимальных единицах. Даты — текст YYYY-MM-DD.
 * Логические поля — 0 или 1.
 *
 * Списки значений (банк, вид счёта, валюта, статус) база не проверяет:
 * чтобы добавить банк или валюту, в SQLite пришлось бы пересобирать таблицу.
 * Их проверяет репозиторий при чтении строки. База проверяет форму:
 * типы, обязательность, связи, уникальность, формат даты.
 */

const DATE = (column: string) => `${column} GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`;
const BOOL = (column: string) => `${column} IN (0, 1)`;
const CURRENCY = (column: string) => `length(${column}) = 3 AND ${column} = upper(${column})`;

export const migration001: Migration = {
  version: 1,
  name: 'initial',
  sql: `
CREATE TABLE accounts (
  id                    TEXT PRIMARY KEY NOT NULL,
  bank_id               TEXT NOT NULL,
  name                  TEXT NOT NULL CHECK (length(trim(name)) > 0),
  last_symbols          TEXT NOT NULL DEFAULT '',
  currency              TEXT NOT NULL CHECK (${CURRENCY('currency')}),
  kind                  TEXT NOT NULL,
  balance_minor         INTEGER NOT NULL DEFAULT 0,
  balance_as_of         TEXT CHECK (balance_as_of IS NULL OR ${DATE('balance_as_of')}),
  note                  TEXT NOT NULL DEFAULT '',
  is_business           INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('is_business')}),
  is_shared             INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('is_shared')}),
  include_in_net_worth  INTEGER NOT NULL DEFAULT 1 CHECK (${BOOL('include_in_net_worth')}),
  archived              INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('archived')}),
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
) STRICT;

CREATE TABLE categories (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  kind        TEXT NOT NULL,
  parent_id   TEXT REFERENCES categories (id) ON DELETE SET NULL,
  is_system   INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('is_system')}),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  CHECK (parent_id IS NULL OR parent_id <> id)
) STRICT;

CREATE INDEX categories_parent ON categories (parent_id);

CREATE TABLE projects (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  note          TEXT NOT NULL DEFAULT '',
  target_minor  INTEGER CHECK (target_minor IS NULL OR target_minor >= 0),
  currency      TEXT NOT NULL CHECK (${CURRENCY('currency')}),
  archived      INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('archived')}),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
) STRICT;

CREATE TABLE transactions (
  id                     TEXT PRIMARY KEY NOT NULL,
  account_id             TEXT NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
  amount_minor           INTEGER NOT NULL,
  currency               TEXT NOT NULL CHECK (${CURRENCY('currency')}),
  booked_on              TEXT NOT NULL CHECK (${DATE('booked_on')}),
  description            TEXT NOT NULL DEFAULT '',
  note                   TEXT NOT NULL DEFAULT '',
  category_id            TEXT REFERENCES categories (id) ON DELETE SET NULL,
  status                 TEXT NOT NULL,
  source                 TEXT NOT NULL,
  external_id            TEXT,
  transfer_group_id      TEXT,
  project_id             TEXT REFERENCES projects (id) ON DELETE SET NULL,
  needs_category_review  INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('needs_category_review')}),
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
) STRICT;

CREATE INDEX transactions_account_date ON transactions (account_id, booked_on);
CREATE INDEX transactions_date ON transactions (booked_on);
CREATE INDEX transactions_category ON transactions (category_id) WHERE category_id IS NOT NULL;
CREATE INDEX transactions_project ON transactions (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX transactions_transfer ON transactions (transfer_group_id) WHERE transfer_group_id IS NOT NULL;
CREATE INDEX transactions_external ON transactions (account_id, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE recurring_payments (
  id                TEXT PRIMARY KEY NOT NULL,
  account_id        TEXT NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
  name              TEXT NOT NULL CHECK (length(trim(name)) > 0),
  amount_minor      INTEGER NOT NULL CHECK (amount_minor > 0),
  currency          TEXT NOT NULL CHECK (${CURRENCY('currency')}),
  recurrence_kind   TEXT NOT NULL,
  weekday           INTEGER CHECK (weekday IS NULL OR weekday BETWEEN 1 AND 7),
  day_of_month      INTEGER CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 31),
  month             INTEGER CHECK (month IS NULL OR month BETWEEN 1 AND 12),
  starts_on         TEXT NOT NULL CHECK (${DATE('starts_on')}),
  ends_on           TEXT CHECK (ends_on IS NULL OR (${DATE('ends_on')} AND ends_on >= starts_on)),
  paused            INTEGER NOT NULL DEFAULT 0 CHECK (${BOOL('paused')}),
  note              TEXT NOT NULL DEFAULT '',
  match_hint        TEXT NOT NULL DEFAULT '',
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL,
  CHECK ((weekday IS NULL) <> (day_of_month IS NULL)),
  CHECK (month IS NULL OR day_of_month IS NOT NULL)
) STRICT;

CREATE INDEX recurring_payments_account ON recurring_payments (account_id);

CREATE TABLE payment_instances (
  id                      TEXT PRIMARY KEY NOT NULL,
  template_id             TEXT NOT NULL REFERENCES recurring_payments (id) ON DELETE CASCADE,
  account_id              TEXT NOT NULL REFERENCES accounts (id) ON DELETE RESTRICT,
  period_key              TEXT NOT NULL CHECK (length(period_key) > 0),
  due_on                  TEXT NOT NULL CHECK (${DATE('due_on')}),
  amount_minor            INTEGER NOT NULL CHECK (amount_minor > 0),
  currency                TEXT NOT NULL CHECK (${CURRENCY('currency')}),
  status                  TEXT NOT NULL,
  matched_transaction_id  TEXT REFERENCES transactions (id) ON DELETE SET NULL,
  created_at              TEXT NOT NULL,
  updated_at              TEXT NOT NULL,
  UNIQUE (template_id, period_key)
) STRICT;

CREATE INDEX payment_instances_account_due ON payment_instances (account_id, due_on);
CREATE INDEX payment_instances_due ON payment_instances (due_on);
CREATE INDEX payment_instances_matched ON payment_instances (matched_transaction_id)
  WHERE matched_transaction_id IS NOT NULL;
`,
};

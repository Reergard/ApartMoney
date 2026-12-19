import type { Migration } from './types';

/*
 * Настройки первого запуска: валюта, день и сумма зарплаты, счёт зарплаты.
 * Одна строка на устройство (id = 1). Без строки приложение показывает онбординг.
 */

export const migration002: Migration = {
  version: 2,
  name: 'settings',
  sql: `
CREATE TABLE settings (
  id                 INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  base_currency      TEXT NOT NULL CHECK (length(base_currency) = 3 AND base_currency = upper(base_currency)),
  payday             INTEGER CHECK (payday IS NULL OR payday BETWEEN 1 AND 31),
  delay_buffer_days  INTEGER NOT NULL DEFAULT 0 CHECK (delay_buffer_days >= 0),
  salary_minor       INTEGER CHECK (salary_minor IS NULL OR salary_minor > 0),
  salary_account_id  TEXT REFERENCES accounts (id) ON DELETE SET NULL,
  onboarded_on       TEXT CHECK (onboarded_on IS NULL OR onboarded_on GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
) STRICT;
`,
};

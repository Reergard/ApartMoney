import type { AppSettings } from '@apartmoney/core';
import type { SqlRow } from '../driver';
import type { RepoContext } from '../context';
import {
  readCurrency,
  readInt,
  readIntOrNull,
  readTextOrNull,
  writeInt,
  writeIntOrNull,
} from '../rows';

const COLUMNS =
  'base_currency, payday, delay_buffer_days, salary_minor, salary_account_id, onboarded_on';

/** Настройки устройства — одна строка. `get()` даёт null, пока первый запуск не пройден. */
export function settingsRepository({ db, now }: RepoContext) {
  return {
    async get(): Promise<AppSettings | null> {
      const row = await db.get(`SELECT ${COLUMNS} FROM settings WHERE id = 1`);
      return row ? fromRow(row) : null;
    },

    async save(settings: AppSettings): Promise<void> {
      const at = now();
      await db.run(
        `INSERT INTO settings (id, ${COLUMNS}, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           base_currency = excluded.base_currency,
           payday = excluded.payday,
           delay_buffer_days = excluded.delay_buffer_days,
           salary_minor = excluded.salary_minor,
           salary_account_id = excluded.salary_account_id,
           onboarded_on = excluded.onboarded_on,
           updated_at = excluded.updated_at`,
        [
          settings.baseCurrency,
          writeIntOrNull(settings.payday, 'payday'),
          writeInt(settings.delayBufferDays, 'delayBufferDays'),
          writeIntOrNull(settings.salaryMinor, 'salaryMinor'),
          settings.salaryAccountId,
          settings.onboardedOn,
          at,
          at,
        ],
      );
    },
  };
}

export type SettingsRepository = ReturnType<typeof settingsRepository>;

function fromRow(row: SqlRow): AppSettings {
  return {
    baseCurrency: readCurrency(row.base_currency, 'settings.base_currency'),
    payday: readIntOrNull(row.payday, 'settings.payday'),
    delayBufferDays: readInt(row.delay_buffer_days, 'settings.delay_buffer_days'),
    salaryMinor: readIntOrNull(row.salary_minor, 'settings.salary_minor'),
    salaryAccountId: readTextOrNull(row.salary_account_id, 'settings.salary_account_id'),
    onboardedOn: readTextOrNull(row.onboarded_on, 'settings.onboarded_on'),
  };
}

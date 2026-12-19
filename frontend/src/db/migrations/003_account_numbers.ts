import type { Migration } from './types';

/*
 * Номер счёта и код банка. У карты и наличных — пустые строки.
 * Последние 4 цифры (`last_symbols`) остаются: у карты их вводят, у счёта берут из номера.
 */

export const migration003: Migration = {
  version: 3,
  name: 'account_numbers',
  sql: `
ALTER TABLE accounts ADD COLUMN account_number TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN bank_code TEXT NOT NULL DEFAULT ''
  CHECK (bank_code = '' OR bank_code GLOB '[0-9][0-9][0-9][0-9]');
`,
};

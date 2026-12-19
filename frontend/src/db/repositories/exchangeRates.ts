import type { ExchangeRate, RateTable } from '@apartmoney/core';
import type { RepoContext } from '../context';
import { readCurrency, readInt, readText, writeInt } from '../rows';

export type RateSource = 'cnb' | 'manual';

/**
 * Курсы валют по дням. Курс ČNB заменяет ручной на ту же дату,
 * ручной курс не перезаписывает скачанный.
 */
export function exchangeRatesRepository({ db, now }: RepoContext) {
  return {
    async saveTable(table: RateTable, source: RateSource): Promise<void> {
      const at = now();
      for (const rate of table.rates) {
        await db.run(
          `INSERT INTO exchange_rates (rate_date, currency, amount, rate_milli, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (rate_date, currency) DO UPDATE SET
             amount = excluded.amount, rate_milli = excluded.rate_milli,
             source = excluded.source, created_at = excluded.created_at
           WHERE excluded.source = 'cnb' OR exchange_rates.source = 'manual'`,
          [
            table.date,
            rate.currency,
            writeInt(rate.amount, 'amount'),
            writeInt(rate.rateMilli, 'rateMilli'),
            source,
            at,
          ],
        );
      }
    },

    /** Все таблицы по датам, от старых к новым. */
    async listTables(): Promise<RateTable[]> {
      const rows = await db.all(
        'SELECT rate_date, currency, amount, rate_milli FROM exchange_rates ORDER BY rate_date, currency',
      );
      const byDate = new Map<string, ExchangeRate[]>();
      for (const row of rows) {
        const date = readText(row.rate_date, 'exchange_rates.rate_date');
        const list = byDate.get(date) ?? [];
        list.push({
          currency: readCurrency(row.currency, 'exchange_rates.currency'),
          amount: readInt(row.amount, 'exchange_rates.amount'),
          rateMilli: readInt(row.rate_milli, 'exchange_rates.rate_milli'),
        });
        byDate.set(date, list);
      }
      return [...byDate].map(([date, rates]) => ({ date, rates }));
    },

    /** Когда последний раз скачивали курс ČNB (ISO-момент). null — ни разу. */
    async lastFetchedAt(): Promise<string | null> {
      const row = await db.get(
        "SELECT max(created_at) AS at FROM exchange_rates WHERE source = 'cnb'",
      );
      return row?.at === null || row?.at === undefined
        ? null
        : readText(row.at, 'exchange_rates.at');
    },

    /** Дата самого свежего курса и откуда он. null — курсов нет. */
    async latest(): Promise<{ date: string; source: RateSource } | null> {
      const row = await db.get(
        `SELECT rate_date, source FROM exchange_rates
         ORDER BY rate_date DESC, source = 'cnb' DESC LIMIT 1`,
      );
      if (!row) return null;
      return {
        date: readText(row.rate_date, 'exchange_rates.rate_date'),
        source: readText(row.source, 'exchange_rates.source') === 'cnb' ? 'cnb' : 'manual',
      };
    },
  };
}

export type ExchangeRatesRepository = ReturnType<typeof exchangeRatesRepository>;

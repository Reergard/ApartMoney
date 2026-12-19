import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { parseCnbDaily, parseRateMilli, todayIso } from '@apartmoney/core';
import type { CurrencyCode, RateTable } from '@apartmoney/core';
import type { Database } from '../db';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

/*
 * Курсы ČNB. Решение пользователя 2026-12-19: раз в день приложение скачивает курс.
 * Наружу уходит только запрос файла курсов, без данных человека.
 * В браузере (npm run dev) сайт ČNB может не отдать файл из-за CORS — тогда курс вводится вручную.
 * На телефоне запрос идёт через нативный HTTP Capacitor, CORS ему не мешает.
 */

const CNB_DAILY_URL =
  'https://www.cnb.cz/en/financial-markets/foreign-exchange-market/central-bank-exchange-rate-fixing/central-bank-exchange-rate-fixing/daily.txt';

async function downloadText(url: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url, responseType: 'text' });
    if (response.status !== 200) throw new Error(`ČNB ответил ${response.status}`);
    return String(response.data);
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`ČNB ответил ${response.status}`);
  return response.text();
}

/** Скачивает сегодняшний курс ČNB и сохраняет его. */
export async function refreshCnbRates(db: Database): Promise<RateTable> {
  const table = parseCnbDaily(await downloadText(CNB_DAILY_URL));
  await db.exchangeRates.saveTable(table, 'cnb');
  return table;
}

/** Скачивать ли сегодня: последний удачный раз был не сегодня. */
export function shouldRefresh(lastFetchedAt: string | null, today = todayIso()): boolean {
  if (lastFetchedAt === null) return true;
  return todayIso(new Date(lastFetchedAt)) < today;
}

export class RateInputError extends Error {}

/** Ручной курс на сегодня: сколько крон за 1 единицу валюты (у JPY и HUF — за 100). */
export async function saveManualRate(
  db: Database,
  input: { currency: CurrencyCode; rate: string },
  today = todayIso(),
): Promise<void> {
  if (input.currency === 'CZK') throw new RateInputError('Для кроны курс не нужен');
  const rateMilli = parseRateMilli(input.rate);
  if (rateMilli === null) throw new RateInputError('Курс — число больше нуля, до 3 знаков');
  await db.exchangeRates.saveTable(
    {
      date: today,
      rates: [{ currency: input.currency, amount: unitsFor(input.currency), rateMilli }],
    },
    'manual',
  );
}

/** ČNB даёт курс JPY и HUF за 100 единиц, остальные за 1. */
export function unitsFor(currency: CurrencyCode): number {
  return currency === 'JPY' || currency === 'HUF' ? 100 : 1;
}

export type RatesState = {
  tables: RateTable[];
  latest: { date: string; source: 'cnb' | 'manual' } | null;
};

export function useRates() {
  const db = useDatabase();
  return useQuery<RatesState>({
    queryKey: queryKeys.rates,
    queryFn: async () => ({
      tables: await db.exchangeRates.listTables(),
      latest: await db.exchangeRates.latest(),
    }),
  });
}

function useRatesMutation<T>(fn: (db: Database, input: T) => Promise<unknown>) {
  const db = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => fn(db, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.rates }),
  });
}

export const useRefreshRates = () => useRatesMutation((db) => refreshCnbRates(db));

export const useSaveManualRate = () =>
  useRatesMutation((db, input: { currency: CurrencyCode; rate: string }) =>
    saveManualRate(db, input),
  );

/** Раз в день при запуске тихо обновляет курс. Ошибка сети не мешает работе. */
export function useDailyRatesRefresh() {
  const db = useDatabase();
  const queryClient = useQueryClient();
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (!shouldRefresh(await db.exchangeRates.lastFetchedAt())) return;
        await refreshCnbRates(db);
        if (active) await queryClient.invalidateQueries({ queryKey: queryKeys.rates });
      } catch {
        // Нет сети или CORS в браузере — курс можно ввести вручную в «Ещё».
      }
    })();
    return () => {
      active = false;
    };
  }, [db, queryClient]);
}

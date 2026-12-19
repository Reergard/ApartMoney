import { useQuery } from '@tanstack/react-query';
import type { AppSettings } from '@apartmoney/core';
import { useDatabase } from './databaseContext';
import { queryKeys } from './queryKeys';

export function useSettings() {
  const db = useDatabase();
  return useQuery<AppSettings | null>({
    queryKey: queryKeys.settings,
    queryFn: () => db.settings.get(),
  });
}

/** Первый запуск пройден, если настройки сохранены и в них есть дата онбординга. */
export function isOnboarded(settings: AppSettings | null | undefined): boolean {
  return Boolean(settings?.onboardedOn);
}

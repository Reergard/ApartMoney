import { createContext, use } from 'react';
import type { Database } from '../db';

export const DatabaseContext = createContext<Database | null>(null);

/** Репозитории для сервисов и запросов. Вне `DatabaseProvider` — ошибка разработчика. */
export function useDatabase(): Database {
  const db = use(DatabaseContext);
  if (!db) throw new Error('useDatabase вызван вне DatabaseProvider');
  return db;
}

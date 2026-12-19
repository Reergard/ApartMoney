import type { SqlExecutor } from './driver';

/** Что нужно каждому репозиторию. Часы и генератор id подменяются в тестах. */
export type RepoContext = {
  db: SqlExecutor;
  newId: () => string;
  /** Момент записи в ISO 8601, для служебных created_at / updated_at. */
  now: () => string;
};

export function defaultNewId(): string {
  return crypto.randomUUID();
}

export function defaultNow(): string {
  return new Date().toISOString();
}

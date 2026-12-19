/**
 * Общий интерфейс к SQLite. Репозитории знают только его, поэтому в браузере
 * работает sql.js, а на телефоне позже встанет нативный плагин с SQLCipher.
 * Все методы асинхронные: нативный плагин отвечает через мост Capacitor.
 */

export type SqlValue = string | number | null | Uint8Array;

export type SqlParams = readonly SqlValue[];

export type SqlRow = Record<string, SqlValue>;

export type RunResult = {
  /** Сколько строк изменила команда. */
  changes: number;
};

/** То, чем пользуются репозитории: одна команда или чтение строк. */
export interface SqlExecutor {
  run(sql: string, params?: SqlParams): Promise<RunResult>;
  all<T extends SqlRow = SqlRow>(sql: string, params?: SqlParams): Promise<T[]>;
  get<T extends SqlRow = SqlRow>(sql: string, params?: SqlParams): Promise<T | null>;
}

export interface SqlDriver extends SqlExecutor {
  /** Несколько команд через `;` без параметров. Нужен миграциям. */
  exec(sql: string): Promise<void>;
  /**
   * Всё внутри `fn` либо записывается целиком, либо откатывается.
   * Внутри пользуйся только переданным `tx`: вызов самого драйвера будет ждать
   * конца транзакции и зависнет.
   */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export class DbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DbError';
  }
}

import type { Database } from 'sql.js';
import type { RunResult, SqlDriver, SqlExecutor, SqlParams, SqlRow } from './driver';
import { DbError } from './driver';

type Options = {
  /** Вызывается после каждой успешной записи вне транзакции и после каждого commit. */
  onWrite?: () => void;
};

/**
 * Драйвер поверх sql.js (SQLite в WebAssembly). Только для разработки в браузере
 * и для тестов: sql.js не шифрует базу.
 *
 * Все обращения идут в одну очередь, поэтому транзакция не перемешивается
 * с чужими командами, даже если экран успел сделать запрос посередине.
 */
export class SqlJsDriver implements SqlDriver {
  private readonly db: Database;
  private readonly onWrite: () => void;
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(db: Database, options: Options = {}) {
    this.db = db;
    this.onWrite = options.onWrite ?? (() => {});
    this.db.run('PRAGMA foreign_keys = ON');
  }

  run(sql: string, params: SqlParams = []): Promise<RunResult> {
    return this.enqueue(() => {
      const result = runSync(this.db, sql, params);
      if (result.changes > 0) this.onWrite();
      return result;
    });
  }

  all<T extends SqlRow = SqlRow>(sql: string, params: SqlParams = []): Promise<T[]> {
    return this.enqueue(() => allSync<T>(this.db, sql, params));
  }

  get<T extends SqlRow = SqlRow>(sql: string, params: SqlParams = []): Promise<T | null> {
    return this.enqueue((): T | null => allSync<T>(this.db, sql, params)[0] ?? null);
  }

  exec(sql: string): Promise<void> {
    return this.enqueue(() => {
      this.db.exec(sql);
      this.onWrite();
    });
  }

  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      this.db.run('BEGIN IMMEDIATE');
      let active = true;
      const db = this.db;
      const guard = () => {
        if (!active) throw new DbError('транзакция уже завершена');
      };
      const tx: SqlExecutor = {
        run: async (sql, params = []) => (guard(), runSync(db, sql, params)),
        all: async <R extends SqlRow = SqlRow>(sql: string, params: SqlParams = []) => (
          guard(),
          allSync<R>(db, sql, params)
        ),
        get: async <R extends SqlRow = SqlRow>(
          sql: string,
          params: SqlParams = [],
        ): Promise<R | null> => (guard(), allSync<R>(db, sql, params)[0] ?? null),
      };
      try {
        const result = await fn(tx);
        active = false;
        db.run('COMMIT');
        this.onWrite();
        return result;
      } catch (error) {
        active = false;
        db.run('ROLLBACK');
        throw error;
      }
    });
  }

  /** Снимок файла базы для сохранения. Идёт через очередь, поэтому не режет транзакцию. */
  snapshot(): Promise<Uint8Array> {
    return this.enqueue(() => this.db.export());
  }

  close(): Promise<void> {
    return this.enqueue(() => {
      this.closed = true;
      this.db.close();
    });
  }

  private enqueue<T>(task: () => T | Promise<T>): Promise<T> {
    const next = this.queue.then(() => {
      if (this.closed) throw new DbError('база закрыта');
      return task();
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}

function runSync(db: Database, sql: string, params: SqlParams): RunResult {
  db.run(sql, [...params]);
  return { changes: db.getRowsModified() };
}

function allSync<T extends SqlRow>(db: Database, sql: string, params: SqlParams): T[] {
  const statement = db.prepare(sql);
  try {
    statement.bind([...params]);
    const rows: T[] = [];
    while (statement.step()) rows.push(statement.getAsObject() as T);
    return rows;
  } finally {
    statement.free();
  }
}

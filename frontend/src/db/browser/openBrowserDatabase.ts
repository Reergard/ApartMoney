import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { migrate } from '../migrate';
import type { MigrationReport } from '../migrate';
import { createRepositories } from '../repositories';
import type { Database } from '../repositories';
import { SqlJsDriver } from '../sqljsDriver';
import { loadFile, saveFile } from './indexedDbFile';

const FILE_KEY = 'main.sqlite';
const SAVE_DELAY_MS = 300;

export type OpenedDatabase = {
  db: Database;
  migration: MigrationReport;
  /** Сохранить немедленно, не дожидаясь паузы. */
  flush(): Promise<void>;
  close(): Promise<void>;
};

/**
 * База для разработки в браузере: sql.js в памяти, файл в IndexedDB.
 * После записи файл сохраняется через короткую паузу и при сворачивании вкладки.
 */
export async function openBrowserDatabase(): Promise<OpenedDatabase> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const bytes = await loadFile(FILE_KEY);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let saving: Promise<void> = Promise.resolve();

  const driver: SqlJsDriver = new SqlJsDriver(
    bytes ? new SQL.Database(bytes) : new SQL.Database(),
    {
      onWrite: () => {
        dirty = true;
        clearTimeout(timer);
        timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
      },
    },
  );

  function flush(): Promise<void> {
    clearTimeout(timer);
    if (!dirty) return saving;
    dirty = false;
    saving = saving.then(async () => saveFile(FILE_KEY, await driver.snapshot()));
    return saving;
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);

  const migration = await migrate(driver);
  await flush();

  return {
    db: createRepositories(driver),
    migration,
    flush,
    async close() {
      await flush();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      await driver.close();
    },
  };
}

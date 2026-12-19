import initSqlJs from 'sql.js';
import { migrate } from './migrate';
import { createRepositories } from './repositories';
import { SqlJsDriver } from './sqljsDriver';

/** Чистая база в памяти со всеми миграциями. Только для тестов. */
export async function memoryDatabase(bytes?: Uint8Array) {
  const SQL = await initSqlJs();
  const driver = new SqlJsDriver(bytes ? new SQL.Database(bytes) : new SQL.Database());
  await migrate(driver);
  let counter = 0;
  const db = createRepositories(driver, {
    newId: () => `id-${++counter}`,
    now: () => '2026-12-19T10:00:00.000Z',
  });
  return { driver, db };
}

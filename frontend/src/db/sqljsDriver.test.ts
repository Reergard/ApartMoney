import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { SqlJsDriver } from './sqljsDriver';

async function driverWithTable(onWrite?: () => void) {
  const SQL = await initSqlJs();
  const driver = new SqlJsDriver(new SQL.Database(), { onWrite });
  await driver.exec('CREATE TABLE t (n INTEGER NOT NULL) STRICT');
  return { SQL, driver };
}

describe('SqlJsDriver', () => {
  it('транзакция откатывается при ошибке', async () => {
    const { driver } = await driverWithTable();
    await expect(
      driver.transaction(async (tx) => {
        await tx.run('INSERT INTO t VALUES (?)', [1]);
        throw new Error('стоп');
      }),
    ).rejects.toThrow('стоп');
    expect(await driver.all('SELECT n FROM t')).toEqual([]);
  });

  it('команды снаружи ждут конца транзакции', async () => {
    const { driver } = await driverWithTable();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const tx = driver.transaction(async (t) => {
      await t.run('INSERT INTO t VALUES (1)');
      await gate;
      await t.run('INSERT INTO t VALUES (2)');
    });
    const outside = driver.all<{ n: number }>('SELECT n FROM t ORDER BY n');
    release();
    await tx;
    expect((await outside).map((r) => r.n)).toEqual([1, 2]);
  });

  it('сообщает о записи, но не о чтении', async () => {
    let writes = 0;
    const { driver } = await driverWithTable(() => writes++);
    writes = 0;
    await driver.all('SELECT * FROM t');
    expect(writes).toBe(0);
    await driver.run('INSERT INTO t VALUES (1)');
    await driver.transaction((tx) => tx.run('INSERT INTO t VALUES (2)'));
    expect(writes).toBe(2);
  });

  it('снимок открывается заново со всеми данными, внешние ключи остаются включены', async () => {
    const { SQL, driver } = await driverWithTable();
    await driver.run('INSERT INTO t VALUES (7)');
    const bytes = await driver.snapshot();
    expect((await driver.get<{ foreign_keys: number }>('PRAGMA foreign_keys'))?.foreign_keys).toBe(
      1,
    );
    const reopened = new SqlJsDriver(new SQL.Database(bytes));
    expect(await reopened.all('SELECT n FROM t')).toEqual([{ n: 7 }]);
  });

  it('после закрытия отвечает ошибкой', async () => {
    const { driver } = await driverWithTable();
    await driver.close();
    await expect(driver.all('SELECT 1')).rejects.toThrow('база закрыта');
  });
});
